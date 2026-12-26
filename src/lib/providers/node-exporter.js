import { formatBytes, formatRate, formatShare, formatUptime, ratio } from '#lib/format.js';
import { t } from '#lib/i18n/t.js';
import {
	coreLoads,
	keptHistory,
	parseKernelCache,
	parseTemperatures,
	readCpuCounters,
	readMetric
} from './sensors.js';

/**
 * Une machine Linux quelconque par Node Exporter (`/metrics`) : les cartes Hyperviseur et Stockage, et
 * une ligne de Ressources dont Preemdesk tient l'historique, comme pour Unraid. Node Exporter ne donne
 * que des compteurs : la charge du CPU et le débit réseau se calculent entre deux relevés.
 */

const WARN_PERCENT = 85;
const HOT_CELSIUS = 80;
/** Les interfaces qui ne sont pas la sortie de la machine : boucle, ponts et cartes des conteneurs. */
const VIRTUAL_LINK =
	/^(lo|veth|docker|br-|virbr|tap|fwbr|fwpr|fwln|cali|flannel|cni|vnet|kube|tun|wg)/;
/** Ce qui n'est pas un disque : mémoire, images en lecture seule, montages du noyau. */
const VIRTUAL_FS = new Set([
	'tmpfs',
	'devtmpfs',
	'ramfs',
	'overlay',
	'squashfs',
	'nsfs',
	'fuse.lxcfs',
	'efivarfs',
	'autofs',
	'proc',
	'sysfs',
	'cgroup2'
]);
/** Les disques qui en répètent d'autres (RAID, LVM, chiffrement) ou n'en sont pas : leurs octets compteraient deux fois. */
const VIRTUAL_DISK = /^(loop|ram|sr|zram|dm-|md|nbd|fd)/;
/** L'état d'un pool ZFS, en mots. */
const POOL_STATES = /** @type {Record<string, string>} */ ({
	degraded: 'dégradé',
	faulted: 'en panne',
	offline: 'hors ligne',
	unavail: 'indisponible',
	removed: 'retiré',
	suspended: 'suspendu'
});
/** Une première lecture n'a rien à comparer : la seconde vient après ce délai. */
const FIRST_GAP_MS = 1000;

/**
 * Une métrique sans étiquette (`node_load1 0.52`), ou `null`.
 * @param {string} text
 * @param {string} name
 */
function readValue(text, name) {
	const line = text.split('\n').find((row) => row.startsWith(`${name} `));
	const value = line ? Number(line.slice(name.length + 1)) : NaN;
	return Number.isFinite(value) ? value : null;
}

/**
 * Les octets reçus et envoyés par chaque interface réelle de la machine, la plus chargée d'abord.
 * @param {string} text
 * @returns {{ device: string, rx: number, tx: number }[]}
 */
export function readLinks(text) {
	const sent = new Map(
		readMetric(text, 'node_network_transmit_bytes_total').map(({ labels, value }) => [
			labels.device,
			value
		])
	);
	const links = readMetric(text, 'node_network_receive_bytes_total')
		.filter(({ labels }) => !VIRTUAL_LINK.test(labels.device ?? ''))
		.map(({ labels, value }) => ({
			device: labels.device,
			rx: value,
			tx: sent.get(labels.device) ?? 0
		}));
	return links.sort((a, b) => b.rx + b.tx - (a.rx + a.tx));
}

/**
 * La sortie de la machine : l'interface réelle la plus chargée.
 * @param {string} text
 * @returns {{ device: string, rx: number, tx: number } | null}
 */
export const readLink = (text) => readLinks(text)[0] ?? null;

/**
 * Le débit de chaque interface entre deux relevés, en octets par seconde reçus (`down`) et envoyés (`up`).
 * @param {{ at: number, links: ReturnType<typeof readLinks> } | undefined} before
 * @param {{ at: number, links: ReturnType<typeof readLinks> }} after
 */
export function linkRates(before, after) {
	const seconds = before ? (after.at - before.at) / 1000 : 0;
	return after.links.map((link) => {
		const from = before?.links.find((other) => other.device === link.device);
		/** @param {number | undefined} a @param {number} b */
		const rate = (a, b) => (a !== undefined && seconds > 0 && b >= a ? (b - a) / seconds : null);
		return { device: link.device, down: rate(from?.rx, link.rx), up: rate(from?.tx, link.tx) };
	});
}

/**
 * La somme d'une métrique sur les lignes retenues, ou `null` si la machine ne la donne pas.
 * @param {string} text
 * @param {string} metric
 * @param {(labels: Record<string, string>) => boolean} [keep]
 */
function sumOf(text, metric, keep = () => true) {
	const rows = readMetric(text, metric).filter(({ labels }) => keep(labels));
	return rows.length ? rows.reduce((total, row) => total + row.value, 0) : null;
}

/**
 * Les compteurs qui ne disent rien seuls : le temps passé à attendre le disque (PSI), les octets lus et
 * écrits par les disques physiques, l'énergie du processeur (RAPL, en joules).
 * @param {string} text
 */
export function readCounters(text) {
	/** @param {Record<string, string>} labels */
	const physical = (labels) => !VIRTUAL_DISK.test(labels.device ?? '');
	return {
		io: readValue(text, 'node_pressure_io_waiting_seconds_total'),
		read: sumOf(text, 'node_disk_read_bytes_total', physical),
		written: sumOf(text, 'node_disk_written_bytes_total', physical),
		joules: sumOf(text, 'node_rapl_package_joules_total')
	};
}

/**
 * La mémoire, en octets, comme `free` la compte : utilisé = total − disponible.
 * @param {string} text
 */
function readMemory(text) {
	const total = readValue(text, 'node_memory_MemTotal_bytes');
	const available = readValue(text, 'node_memory_MemAvailable_bytes');
	const free = readValue(text, 'node_memory_MemFree_bytes');
	const swapTotal = readValue(text, 'node_memory_SwapTotal_bytes') ?? 0;
	const swapFree = readValue(text, 'node_memory_SwapFree_bytes') ?? 0;
	const used = total !== null && available !== null ? total - available : null;
	return { total, used, free, swapTotal, swapUsed: Math.max(0, swapTotal - swapFree) };
}

/**
 * Le nom de la machine et son système.
 * @param {string} text
 */
function readIdentity(text) {
	const uname = readMetric(text, 'node_uname_info')[0]?.labels ?? {};
	const os = readMetric(text, 'node_os_info')[0]?.labels ?? {};
	return {
		name: String(uname.nodename ?? 'linux').toUpperCase(),
		system: os.pretty_name ?? os.name ?? (uname.release ? `Linux ${uname.release}` : 'Linux')
	};
}

/**
 * La carte Hyperviseur d'une machine Linux.
 * @param {string} text La réponse de `/metrics`.
 * @param {Rates} rates Calculés entre deux relevés.
 * @param {Record<string, (number | null)[]>} [history] La dernière heure : `ram`, `io`, `cpuTemp`, `diskTemp`.
 */
export function mapNodeExporter(text, rates, history = {}) {
	const { name, system } = readIdentity(text);
	const memory = readMemory(text);
	const ram = ratio(memory.used, memory.total);
	const swap = ratio(memory.swapUsed, memory.swapTotal);
	const cache = parseKernelCache(text);
	const temps = parseTemperatures(text);
	const boot = readValue(text, 'node_boot_time_seconds');
	const clock = readValue(text, 'node_time_seconds');
	const threads = Object.keys(readCpuCounters(text)).length;
	const load = readValue(text, 'node_load1');
	const disks = rates.read === null || rates.written === null ? null : rates.read + rates.written;
	const short = { short: true };
	/**
	 * @param {string} label
	 * @param {number} value
	 * @param {(number | null)[] | undefined} points
	 * @param {string} color
	 */
	const temperature = (label, value, points, color) => ({
		label,
		value: `${Math.round(value)} °C`,
		pct: value,
		color,
		warn: value >= HOT_CELSIUS,
		history: points
	});

	return {
		name,
		spec: [system, threads ? `${threads}t` : null, formatBytes(memory.total)]
			.filter(Boolean)
			.join(' · '),
		uptime: boot !== null && clock !== null ? formatUptime(clock - boot) : '—',
		cpu: rates.cores ? Math.round(rates.cores.reduce((a, b) => a + b, 0) / rates.cores.length) : 0,
		ram: Math.round(ram),
		ramDetail: formatShare(memory.used, memory.total),
		ramHistory: history.ram,
		cores: rates.cores,
		ramParts:
			memory.total && memory.used !== null && memory.free !== null
				? [
						// Utilisé = total − disponible : le cache récupérable n'y est déjà plus.
						{ name: t('système'), bytes: Math.max(0, memory.used), kind: 'host' },
						...(cache === null ? [] : [{ name: t('cache du noyau'), bytes: cache, kind: 'cache' }]),
						{ name: t('libre'), bytes: Math.max(0, memory.free), kind: 'free' }
					]
				: null,
		metrics: [
			...(temps.cpu === null
				? []
				: [temperature('cpu temp', temps.cpu, history.cpuTemp, 'var(--acc)')]),
			...(temps.disk === null
				? []
				: [temperature(temps.diskLabel, temps.disk, history.diskTemp, 'var(--color-violet)')]),
			...(memory.swapTotal > 0
				? [
						{
							label: 'swap',
							value: `${formatBytes(memory.swapUsed, short)} / ${formatBytes(memory.swapTotal, short)}`,
							pct: swap,
							color: 'var(--acc)',
							warn: swap >= WARN_PERCENT
						}
					]
				: []),
			// Le temps où des tâches attendaient le disque (PSI), comme la pression i/o de Proxmox.
			...(rates.io === null
				? []
				: [
						{
							label: t('attente i/o'),
							value: `${rates.io.toFixed(1)} %`,
							pct: rates.io,
							color: 'var(--color-pink)',
							warn: rates.io >= WARN_PERCENT,
							history: history.io
						}
					])
		],
		net: `↓ ${formatRate(rates.rx)} · ↑ ${formatRate(rates.tx)}`,
		pressure: [
			`load ${load ?? '—'}`,
			disks === null ? null : t('disques {rate}', { rate: formatRate(disks) }),
			rates.watts === null ? null : `${Math.round(rates.watts)} W`
		]
			.filter(Boolean)
			.join(' · ')
	};
}

/**
 * Les grappes RAID logicielles (mdadm) et les pools ZFS, et ce qui ne va pas chez eux : `problem` vide
 * pour une grappe saine.
 * @param {string} text
 * @returns {{ name: string, match: (device: string) => boolean, problem: string }[]}
 */
export function readArrays(text) {
	/** @type {Map<string, { failed: number, active: number | null, required: number | null, inactive: boolean }>} */
	const md = new Map();
	/** @param {string} device */
	const of = (device) => {
		let entry = md.get(device);
		if (!entry)
			md.set(device, (entry = { failed: 0, active: null, required: null, inactive: false }));
		return entry;
	};
	for (const { labels, value } of readMetric(text, 'node_md_disks')) {
		if (labels.state === 'failed') of(labels.device).failed += value;
		if (labels.state === 'active') of(labels.device).active = value;
	}
	for (const { labels, value } of readMetric(text, 'node_md_disks_required')) {
		of(labels.device).required = value;
	}
	for (const { labels, value } of readMetric(text, 'node_md_state')) {
		if (labels.state === 'inactive' && value === 1) of(labels.device).inactive = true;
	}
	const arrays = [...md].map(([device, state]) => ({
		name: device,
		match: (/** @type {string} */ name) => name === `/dev/${device}`,
		problem: state.inactive
			? t('RAID arrêté')
			: state.failed > 0
				? t(
						{ one: 'RAID : {n} disque en panne', other: 'RAID : {n} disques en panne' },
						{ n: state.failed }
					)
				: state.active !== null && state.required !== null && state.active < state.required
					? t('RAID dégradé')
					: ''
	}));
	const pools = readMetric(text, 'node_zfs_zpool_state')
		.filter(({ value }) => value === 1)
		.map(({ labels }) => ({
			name: labels.zpool,
			match: (/** @type {string} */ name) =>
				name === labels.zpool || name.startsWith(`${labels.zpool}/`),
			problem:
				labels.state === 'online'
					? ''
					: `pool ${POOL_STATES[labels.state] ? t(POOL_STATES[labels.state]) : labels.state}`
		}));
	return [...arrays, ...pools];
}

/**
 * La carte Stockage : chaque système de fichiers réel, une fois par disque (un montage lié ne compte pas
 * deux fois), le plus court chemin pour nom. Un volume en lecture seule, ou posé sur une grappe RAID ou
 * un pool ZFS en défaut, porte son problème (`problem`) : la carte le montre en rouge, une alerte critique part.
 * @param {string} text
 */
export function mapNodeExporterStorage(text) {
	const readOnly = new Set(
		readMetric(text, 'node_filesystem_readonly')
			.filter(({ value }) => value === 1)
			.map(({ labels }) => labels.mountpoint)
	);
	const arrays = readArrays(text);
	const free = new Map(
		readMetric(text, 'node_filesystem_avail_bytes').map(({ labels, value }) => [
			labels.mountpoint,
			value
		])
	);
	/** @type {Map<string, { name: string, device: string, size: number, used: number }>} */
	const devices = new Map();
	for (const { labels, value } of readMetric(text, 'node_filesystem_size_bytes')) {
		if (VIRTUAL_FS.has(labels.fstype) || value <= 0 || !free.has(labels.mountpoint)) continue;
		const known = devices.get(labels.device);
		if (known && known.name.length <= labels.mountpoint.length) continue;
		devices.set(labels.device, {
			name: labels.mountpoint,
			device: labels.device,
			size: value,
			used: value - /** @type {number} */ (free.get(labels.mountpoint))
		});
	}
	const placed = new Set();
	const volumes = [...devices.values()]
		.sort((a, b) => a.name.localeCompare(b.name))
		.map(({ name, device, size, used }, i) => {
			const pct = ratio(used, size);
			const array = arrays.find((item) => item.match(device));
			if (array) placed.add(array.name);
			const problem = array?.problem || (readOnly.has(name) ? t('lecture seule') : '');
			const alert = pct >= WARN_PERCENT || Boolean(problem);
			return {
				name,
				value: `${problem ? `${problem} · ` : ''}${formatBytes(used)} / ${formatBytes(size)}`,
				pct,
				alert,
				color: problem
					? 'var(--color-red)'
					: alert
						? 'var(--color-warn)'
						: i % 2
							? 'var(--sec)'
							: 'var(--acc)',
				...(problem ? { problem } : {})
			};
		});
	// Une grappe en défaut sans système de fichiers monté (un volume LVM, une cible iSCSI) a sa ligne à elle.
	for (const array of arrays) {
		if (placed.has(array.name) || !array.problem) continue;
		volumes.push({
			name: array.name,
			value: array.problem,
			pct: 0,
			alert: true,
			color: 'var(--color-red)',
			problem: array.problem
		});
	}
	const count = devices.size;
	return {
		note: [
			`${count} volume${count > 1 ? 's' : ''}`,
			...arrays.map((array) => `${array.name} ${array.problem ? t('en défaut') : 'ok'}`)
		].join(' · '),
		volumes
	};
}

/**
 * Les compteurs d'un relevé, gardés pour le suivant.
 * @typedef {{ at: number, cpu: ReturnType<typeof readCpuCounters>, link: ReturnType<typeof readLink>, counters?: ReturnType<typeof readCounters> }} Reading
 * @typedef {{ cores: number[] | null, rx: number | null, tx: number | null, io: number | null, read: number | null, written: number | null, watts: number | null }} Rates
 */

/** Aucune mesure : le premier relevé, ou une machine qui ne répond plus. @type {Rates} */
export const NO_RATES = {
	cores: null,
	rx: null,
	tx: null,
	io: null,
	read: null,
	written: null,
	watts: null
};

/**
 * La charge des cœurs, le débit, l'attente disque et la consommation entre deux relevés. Un compteur qui
 * recule (redémarrage, compteur RAPL qui reboucle) ne donne rien plutôt qu'un chiffre faux.
 * @param {Reading | undefined} before
 * @param {Reading} after
 * @returns {Rates}
 */
export function ratesBetween(before, after) {
	const seconds = before ? (after.at - before.at) / 1000 : 0;
	/**
	 * @param {number | null | undefined} from
	 * @param {number | null | undefined} to
	 */
	const perSecond = (from, to) =>
		typeof from === 'number' && typeof to === 'number' && seconds > 0 && to >= from
			? (to - from) / seconds
			: null;
	const sameLink = before?.link && after.link && before.link.device === after.link.device;
	const io = perSecond(before?.counters?.io, after.counters?.io);
	return {
		cores: coreLoads(before?.cpu, after.cpu),
		rx: sameLink ? perSecond(before?.link?.rx, after.link?.rx) : null,
		tx: sameLink ? perSecond(before?.link?.tx, after.link?.tx) : null,
		io: io === null ? null : Math.min(100, io * 100),
		read: perSecond(before?.counters?.read, after.counters?.read),
		written: perSecond(before?.counters?.written, after.counters?.written),
		watts: perSecond(before?.counters?.joules, after.counters?.joules)
	};
}

/** @returns {any} */
const holder = () => globalThis;
/** @type {Map<string, Reading>} Le dernier relevé de chaque adresse, gardé au rechargement de la config. */
const readings = (holder().__preemdeskNodeExporter ??= new Map());
/**
 * Le dernier relevé des interfaces de chaque adresse, et le débit qu'il a donné : plusieurs interfaces d'une
 * même machine, relevées ensemble, se partagent une seule lecture.
 * @type {Map<string, { at: number, links: ReturnType<typeof readLinks>, rates: ReturnType<typeof linkRates> }>}
 */
const linkReadings = (holder().__preemdeskNodeExporterLinks ??= new Map());
/** En dessous, une nouvelle demande reprend le débit déjà calculé. */
const LINKS_REUSE_MS = 5000;

/**
 * @param {{ url: string }} config
 * @param {typeof import('./http.server.js').request} request
 */
export function createNodeExporter(config, request) {
	const history = keptHistory(`node-exporter:${config.url}`);
	let latestWatts = /** @type {number | null} */ (null);
	let hasRapl = /** @type {boolean | null} */ (null);
	/** @param {string} text @returns {Reading} */
	const readingOf = (text) => ({
		at: Date.now(),
		cpu: readCpuCounters(text),
		link: readLink(text),
		counters: readCounters(text)
	});

	const fetchText = async () => {
		const response = await request(config.url, { timeoutMs: 4000 });
		if (response.status !== 200)
			throw new Error(t('Node Exporter a répondu {status}', { status: response.status }));
		if (!response.body.includes('node_'))
			throw new Error(t("ce n'est pas Node Exporter à cette adresse"));
		return response.body;
	};

	/**
	 * Un relevé et sa charge. Deux cartes ou le relevé de fond gardent chacun leur précédent (`key`), sans
	 * quoi deux lectures rapprochées se volent la mesure.
	 * @param {string} key
	 */
	const read = async (key) => {
		let text = await fetchText();
		/** @type {Reading} */
		let now = readingOf(text);
		let before = readings.get(key);
		if (!before) {
			before = now;
			await new Promise((resolve) => setTimeout(resolve, FIRST_GAP_MS));
			text = await fetchText();
			now = readingOf(text);
		}
		readings.set(key, now);
		hasRapl = text.includes('node_rapl_');
		const rates = ratesBetween(before, now);
		if (rates.watts !== null) latestWatts = rates.watts;
		return { text, rates };
	};

	return {
		async node() {
			const { text, rates } = await read(`card:${config.url}`);
			const memory = readMemory(text);
			const temps = parseTemperatures(text);
			const series = history.record(Date.now(), {
				ram: ratio(memory.used, memory.total),
				io: rates.io,
				cpuTemp: temps.cpu,
				diskTemp: temps.disk
			});
			return mapNodeExporter(text, rates, series);
		},
		async storage() {
			return mapNodeExporterStorage(await fetchText());
		},
		/** Le relevé de fond de la carte Ressources : CPU, RAM et attente disque, en %, et les cœurs des crêtes. */
		async sample() {
			const { text, rates } = await read(`sample:${config.url}`);
			const memory = readMemory(text);
			return {
				cpu: rates.cores ? rates.cores.reduce((a, b) => a + b, 0) / rates.cores.length : null,
				ram: memory.total ? ratio(memory.used, memory.total) : null,
				io: rates.io,
				cores: rates.cores
			};
		},
		/** Le débit de chaque interface réelle, pour le bloc INTERFACES de la carte Débit. */
		async links() {
			const last = linkReadings.get(config.url);
			if (last && Date.now() - last.at < LINKS_REUSE_MS) return last.rates;
			const now = { at: Date.now(), links: readLinks(await fetchText()) };
			const rates = linkRates(last, now);
			linkReadings.set(config.url, { ...now, rates });
			return rates;
		},
		/** Le nom de la machine et sa description, pour la carte Ressources. */
		async about() {
			const node = mapNodeExporter(await fetchText(), NO_RATES);
			return { name: node.name, note: node.spec };
		},
		/** Consommation instantanée RAPL en watts (null si la machine ne l'expose pas). */
		async watts() {
			if (hasRapl === false) return null;
			if (latestWatts !== null) return latestWatts;
			return (await read(`energy:${config.url}`)).rates.watts;
		}
	};
}
