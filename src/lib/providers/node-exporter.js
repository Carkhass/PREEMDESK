import { formatBytes, formatRate, formatShare, formatUptime, ratio } from '#lib/format.js';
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
 * Les octets reçus et envoyés par la sortie de la machine : l'interface réelle la plus chargée.
 * @param {string} text
 * @returns {{ device: string, rx: number, tx: number } | null}
 */
export function readLink(text) {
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
	return links.sort((a, b) => b.rx + b.tx - (a.rx + a.tx))[0] ?? null;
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
 * @param {{ cores: number[] | null, rx: number | null, tx: number | null }} rates Calculés entre deux relevés.
 * @param {Record<string, (number | null)[]>} [history] La dernière heure : `ram`, `cpuTemp`, `diskTemp`.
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
						{ name: 'système', bytes: Math.max(0, memory.used), kind: 'host' },
						...(cache === null ? [] : [{ name: 'cache du noyau', bytes: cache, kind: 'cache' }]),
						{ name: 'libre', bytes: Math.max(0, memory.free), kind: 'free' }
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
				: [])
		],
		net: `↓ ${formatRate(rates.rx)} · ↑ ${formatRate(rates.tx)}`,
		pressure: `load ${load ?? '—'}`
	};
}

/**
 * La carte Stockage : chaque système de fichiers réel, une fois par disque (un montage lié ne compte pas
 * deux fois), le plus court chemin pour nom.
 * @param {string} text
 */
export function mapNodeExporterStorage(text) {
	const free = new Map(
		readMetric(text, 'node_filesystem_avail_bytes').map(({ labels, value }) => [
			labels.mountpoint,
			value
		])
	);
	/** @type {Map<string, { name: string, size: number, used: number }>} */
	const devices = new Map();
	for (const { labels, value } of readMetric(text, 'node_filesystem_size_bytes')) {
		if (VIRTUAL_FS.has(labels.fstype) || value <= 0 || !free.has(labels.mountpoint)) continue;
		const known = devices.get(labels.device);
		if (known && known.name.length <= labels.mountpoint.length) continue;
		devices.set(labels.device, {
			name: labels.mountpoint,
			size: value,
			used: value - /** @type {number} */ (free.get(labels.mountpoint))
		});
	}
	const volumes = [...devices.values()]
		.sort((a, b) => a.name.localeCompare(b.name))
		.map(({ name, size, used }, i) => {
			const pct = ratio(used, size);
			const alert = pct >= WARN_PERCENT;
			return {
				name,
				value: `${formatBytes(used)} / ${formatBytes(size)}`,
				pct,
				alert,
				color: alert ? 'var(--color-warn)' : i % 2 ? 'var(--sec)' : 'var(--acc)'
			};
		});
	return { note: `${volumes.length} volume${volumes.length > 1 ? 's' : ''}`, volumes };
}

/** Les compteurs d'un relevé, gardés pour le suivant. @typedef {{ at: number, cpu: ReturnType<typeof readCpuCounters>, link: ReturnType<typeof readLink> }} Reading */

/**
 * La charge des cœurs et le débit entre deux relevés.
 * @param {Reading | undefined} before
 * @param {Reading} after
 */
export function ratesBetween(before, after) {
	const seconds = before ? (after.at - before.at) / 1000 : 0;
	const from = before?.link;
	const to = after.link;
	/** @param {'rx' | 'tx'} way */
	const rate = (way) =>
		from && to && from.device === to.device && seconds > 0
			? Math.max(0, (to[way] - from[way]) / seconds)
			: null;
	return { cores: coreLoads(before?.cpu, after.cpu), rx: rate('rx'), tx: rate('tx') };
}

/** @returns {any} */
const holder = () => globalThis;
/** @type {Map<string, Reading>} Le dernier relevé de chaque adresse, gardé au rechargement de la config. */
const readings = (holder().__preemdeskNodeExporter ??= new Map());

/**
 * @param {{ url: string }} config
 * @param {typeof import('./http.server.js').request} request
 */
export function createNodeExporter(config, request) {
	const history = keptHistory(`node-exporter:${config.url}`);

	const fetchText = async () => {
		const response = await request(config.url, { timeoutMs: 4000 });
		if (response.status !== 200) throw new Error(`Node Exporter a répondu ${response.status}`);
		if (!response.body.includes('node_'))
			throw new Error("ce n'est pas Node Exporter à cette adresse");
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
		let now = { at: Date.now(), cpu: readCpuCounters(text), link: readLink(text) };
		let before = readings.get(key);
		if (!before) {
			before = now;
			await new Promise((resolve) => setTimeout(resolve, FIRST_GAP_MS));
			text = await fetchText();
			now = { at: Date.now(), cpu: readCpuCounters(text), link: readLink(text) };
		}
		readings.set(key, now);
		return { text, rates: ratesBetween(before, now) };
	};

	return {
		async node() {
			const { text, rates } = await read(`card:${config.url}`);
			const memory = readMemory(text);
			const temps = parseTemperatures(text);
			const series = history.record(Date.now(), {
				ram: ratio(memory.used, memory.total),
				cpuTemp: temps.cpu,
				diskTemp: temps.disk
			});
			return mapNodeExporter(text, rates, series);
		},
		async storage() {
			return mapNodeExporterStorage(await fetchText());
		},
		/** Le relevé de fond de la carte Ressources : CPU et RAM, en %. */
		async sample() {
			const { text, rates } = await read(`sample:${config.url}`);
			const memory = readMemory(text);
			return {
				cpu: rates.cores ? rates.cores.reduce((a, b) => a + b, 0) / rates.cores.length : null,
				ram: memory.total ? ratio(memory.used, memory.total) : null
			};
		},
		/** Le nom de la machine et sa description, pour la carte Ressources. */
		async about() {
			const node = mapNodeExporter(await fetchText(), { cores: null, rx: null, tx: null });
			return { name: node.name, note: node.spec };
		}
	};
}
