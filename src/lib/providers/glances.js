import { formatBytes, formatRate, formatShare, formatUptime, ratio } from '#lib/format.js';
import { t } from '#lib/i18n/t.js';
import { basicAuth } from '#lib/sources/common.js';
import { splitLogin } from './json.js';
import { keptHistory } from './sensors.js';

/**
 * Une machine par Glances (`/api/4`, ou `/api/3` pour les versions d'avant 4.0) : Linux, Windows ou macOS.
 * Les cartes Hyperviseur et Stockage, une ligne de Ressources dont Preemdesk tient l'historique, les
 * interfaces de la carte Débit, et la liste des processus (le TOP). Glances calcule lui-même ses débits :
 * un seul relevé suffit. Ses noms de champs ont changé en v4 ; chaque lecture accepte les deux.
 */

const WARN_PERCENT = 85;
const HOT_CELSIUS = 80;
/** Les interfaces qui ne sont pas la sortie de la machine : boucle, ponts et cartes des conteneurs. */
const VIRTUAL_LINK =
	/^(lo|veth|docker|br-|virbr|tap|fwbr|fwpr|fwln|cali|flannel|cni|vnet|kube|tun|wg|Loopback)/;
/** Ce qui n'est pas un disque. */
const VIRTUAL_FS = new Set(['tmpfs', 'devtmpfs', 'overlay', 'squashfs', 'ramfs', 'nsfs', 'autofs']);
/** Une partition d'un disque : `sda1`, `vdb2`, `nvme0n1p2`, `mmcblk0p1`. */
const PARTITION = /^((s|h|v|xv)d[a-z]+\d+|(nvme\d+n\d+|mmcblk\d+)p\d+)$/;
/** Les processus que montre le TOP. */
export const TOP_COUNT = 25;

/** @param {unknown} value */
const num = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null);
/** @param {unknown} value */
const list = (value) => (Array.isArray(value) ? value : []);

/**
 * La durée de fonctionnement de Glances (« 3 days, 2:01:03 », « 7:49:45 »), en secondes.
 * @param {unknown} text
 */
export function parseUptime(text) {
	const match = /^(?:(\d+) days?, )?(\d+):(\d\d):(\d\d)/.exec(String(text ?? '').trim());
	if (!match) return null;
	const [, days = '0', hours, minutes, seconds] = match;
	return Number(days) * 86400 + Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
}

/**
 * Le débit d'une interface, en octets par seconde reçus et envoyés : `*_rate_per_sec` en v4, `rx`/`tx`
 * (depuis le relevé précédent de Glances) en v3.
 * @param {any} link
 */
export function linkRate(link) {
	const since = num(link?.time_since_update);
	const v3 = (/** @type {unknown} */ value) =>
		num(value) !== null && since ? /** @type {number} */ (value) / since : null;
	return {
		down: num(link?.bytes_recv_rate_per_sec) ?? v3(link?.rx),
		up: num(link?.bytes_sent_rate_per_sec) ?? v3(link?.tx)
	};
}

/**
 * Les interfaces réelles et leur débit, la plus chargée d'abord.
 * @param {any[]} network
 */
export function readLinks(network) {
	return list(network)
		.filter((link) => link?.interface_name && !VIRTUAL_LINK.test(String(link.interface_name)))
		.map((link) => ({ device: String(link.interface_name), ...linkRate(link) }))
		.sort((a, b) => (b.down ?? 0) + (b.up ?? 0) - ((a.down ?? 0) + (a.up ?? 0)));
}

/**
 * Lu et écrit par les disques, en octets par seconde.
 * @param {any[]} diskio
 */
function diskRate(diskio) {
	let total = 0;
	let known = false;
	for (const disk of list(diskio)) {
		const name = String(disk?.disk_name ?? '');
		// Une partition (sda1, nvme0n1p2) compte déjà dans son disque ; LVM, RAID et boucles aussi.
		if (/^(loop|ram|dm-|md|sr|zram)/.test(name) || PARTITION.test(name)) continue;
		const since = num(disk?.time_since_update);
		for (const way of ['read', 'write']) {
			const rate =
				num(disk?.[`${way}_bytes_rate_per_sec`]) ??
				(since && num(disk?.[`${way}_bytes`]) !== null ? disk[`${way}_bytes`] / since : null);
			if (rate !== null) {
				total += rate;
				known = true;
			}
		}
	}
	return known ? total : null;
}

/**
 * Les températures : le processeur (le cœur le plus chaud), et le disque le plus chaud.
 * @param {any[]} sensors
 */
export function readTemperatures(sensors) {
	const temps = list(sensors).filter(
		(sensor) => String(sensor?.type ?? '').startsWith('temperature') && num(sensor?.value) !== null
	);
	const disk = (/** @type {any} */ sensor) =>
		sensor.type === 'temperature_hdd' ||
		/nvme|composite|ssd|hdd|drivetemp/i.test(String(sensor.label));
	const hottest = (/** @type {any[]} */ items) =>
		items.length ? Math.max(...items.map((item) => item.value)) : null;
	const cpus = temps.filter(
		(sensor) => !disk(sensor) && /package|core|tctl|tdie|cpu/i.test(String(sensor.label))
	);
	const disks = temps.filter(disk);
	return { cpu: hottest(cpus), disk: hottest(disks) };
}

/**
 * La carte Hyperviseur.
 * @param {Record<string, any>} data Les réponses de Glances, par extension.
 * @param {Record<string, (number | null)[]>} [history] La dernière heure : `ram`, `io`, `cpuTemp`, `diskTemp`.
 */
export function mapGlancesNode(data, history = {}) {
	const { system = {}, cpu = {}, percpu, mem = {}, memswap = {}, load = {}, core = {} } = data;
	const temps = readTemperatures(data.sensors);
	const total = num(mem.total);
	const used =
		total !== null && num(mem.available) !== null ? total - mem.available : num(mem.used);
	const swapTotal = num(memswap.total) ?? 0;
	const swap = num(memswap.percent) ?? ratio(memswap.used, swapTotal);
	const io = num(cpu.iowait);
	const link = readLinks(data.network)[0];
	const disks = diskRate(data.diskio);
	// Ce qui n'est ni utilisé ni libre : le cache que le noyau rendra (le `cached` de Glances empiète sur `used`).
	const cache =
		total !== null && used !== null && num(mem.free) !== null
			? Math.max(0, total - used - mem.free) || null
			: null;
	// La moyenne des cœurs : le `cpu.total` de Glances revient parfois à 0 entre deux de ses relevés.
	const coreLoads = list(percpu).map((item) => num(item?.total) ?? 0);
	const threads = num(core.log) ?? list(percpu).length;
	const uptime = parseUptime(data.uptime);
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
	const systemName =
		system.linux_distro ||
		[system.os_name, system.os_version].filter(Boolean).join(' ') ||
		'Glances';

	return {
		name: String(system.hostname ?? 'glances').toUpperCase(),
		spec: [systemName, threads ? `${threads}t` : null, formatBytes(total)]
			.filter(Boolean)
			.join(' · '),
		uptime: uptime === null ? '—' : formatUptime(uptime),
		cpu: Math.round(
			coreLoads.length
				? coreLoads.reduce((a, b) => a + b, 0) / coreLoads.length
				: (num(cpu.total) ?? 0)
		),
		ram: Math.round(num(mem.percent) ?? ratio(used, total)),
		ramDetail: formatShare(used, total),
		ramHistory: history.ram,
		cores: coreLoads.length ? coreLoads : null,
		ramParts:
			total && used !== null && num(mem.free) !== null
				? [
						{ name: t('système'), bytes: Math.max(0, used), kind: 'host' },
						...(cache === null ? [] : [{ name: t('cache du noyau'), bytes: cache, kind: 'cache' }]),
						{ name: t('libre'), bytes: Math.max(0, mem.free), kind: 'free' }
					]
				: null,
		metrics: [
			...(temps.cpu === null
				? []
				: [temperature('cpu temp', temps.cpu, history.cpuTemp, 'var(--acc)')]),
			...(temps.disk === null
				? []
				: [temperature(t('disque temp'), temps.disk, history.diskTemp, 'var(--color-violet)')]),
			...(swapTotal > 0
				? [
						{
							label: 'swap',
							value: `${formatBytes(num(memswap.used), short)} / ${formatBytes(swapTotal, short)}`,
							pct: swap,
							color: 'var(--acc)',
							warn: swap >= WARN_PERCENT
						}
					]
				: []),
			// Le temps que le processeur passe à attendre le disque (Linux).
			...(io === null
				? []
				: [
						{
							label: t('attente i/o'),
							value: `${io.toFixed(1)} %`,
							pct: io,
							color: 'var(--color-pink)',
							warn: io >= WARN_PERCENT,
							history: history.io
						}
					])
		],
		net: `↓ ${formatRate(link?.down)} · ↑ ${formatRate(link?.up)}`,
		pressure: [
			`load ${num(load.min1)?.toFixed(2) ?? '—'}`,
			disks === null ? null : t('disques {rate}', { rate: formatRate(disks) })
		]
			.filter(Boolean)
			.join(' · '),
		// Glances connaît les processus : la carte offre le TOP.
		top: true
	};
}

/**
 * Les grappes RAID logicielles de Glances (`raid`) qui vont mal : un disque manquant ou un état anormal.
 * @param {any} raid
 * @returns {Map<string, string>} Le nom de la grappe (md0) et son problème.
 */
export function raidProblems(raid) {
	/** @type {Map<string, string>} */
	const problems = new Map();
	for (const [name, array] of Object.entries(raid && typeof raid === 'object' ? raid : {})) {
		const used = num(array?.used);
		const available = num(array?.available);
		if (array?.status && array.status !== 'active') problems.set(name, t('RAID arrêté'));
		else if (used !== null && available !== null && used < available) {
			problems.set(name, t('RAID dégradé'));
		}
	}
	return problems;
}

/**
 * La carte Stockage : chaque système de fichiers réel, une fois par disque.
 * @param {Record<string, any>} data
 */
export function mapGlancesStorage(data) {
	const raid = raidProblems(data.raid);
	/** @type {Map<string, any>} */
	const devices = new Map();
	for (const fs of list(data.fs)) {
		const size = num(fs?.size);
		if (!size || VIRTUAL_FS.has(String(fs.fs_type))) continue;
		const known = devices.get(fs.device_name);
		if (known && known.mnt_point.length <= String(fs.mnt_point).length) continue;
		devices.set(fs.device_name, fs);
	}
	const volumes = [...devices.values()]
		.sort((a, b) => String(a.mnt_point).localeCompare(String(b.mnt_point)))
		.map((fs, i) => {
			const used = num(fs.used) ?? 0;
			const pct = num(fs.percent) ?? ratio(used, fs.size);
			const md = String(fs.device_name).replace(/^\/dev\//, '');
			const problem =
				raid.get(md) ?? (/(^|,)ro(,|$)/.test(String(fs.options ?? '')) ? t('lecture seule') : '');
			const alert = pct >= WARN_PERCENT || Boolean(problem);
			return {
				name: String(fs.mnt_point),
				value: `${problem ? `${problem} · ` : ''}${formatBytes(used)} / ${formatBytes(fs.size)}`,
				pct,
				// Pour reconnaître le même disque chez une autre source (`glancesFill`).
				used,
				size: fs.size,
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
	return {
		note: [
			`${volumes.length} volume${volumes.length > 1 ? 's' : ''}`,
			...[...Object.keys(data.raid ?? {})].map(
				(name) => `${name} ${raid.has(name) ? t('en défaut') : 'ok'}`
			)
		].join(' · '),
		volumes
	};
}

/** Un volume NFS arrondit sa taille au bloc d'échange : 1 Mio au plus. */
const SIZE_SLACK = 2 ** 20;

/**
 * Le remplissage que Glances donne aux volumes de Proxmox, par nom : Proxmox compte libre la réserve de Linux,
 * Glances non. Même machine, même taille, et le point de montage du volume, ou à défaut celui qui contient son
 * dossier avec autant d'octets pris (1 % près) : un disque monté plus bas peut manquer à Glances.
 * Sans correspondance sûre, le volume est absent du résultat.
 * @param {{ name: string, used: number, size: number, spots: { host: string, path: string }[] }[]} mounts De `proxmox.mounts`.
 * @param {{ host: string, volumes: { name: string, pct: number, used: number, size: number }[] }[]} machines
 * @returns {Record<string, number>}
 */
export function glancesFill(mounts, machines) {
	/** @type {Record<string, number>} */
	const fill = {};
	for (const { name, used, size, spots } of mounts) {
		const found = spots.flatMap((spot) =>
			machines
				.filter(({ host }) => host === spot.host)
				.flatMap(({ volumes }) => {
					const path = spot.path.replace(/\/+$/, '') || '/';
					const volume = volumes
						.filter((v) => path === v.name || path.startsWith(v.name.replace(/\/*$/, '/')))
						.sort((a, b) => b.name.length - a.name.length)[0];
					if (!volume || Math.abs(volume.size - size) > SIZE_SLACK) return [];
					const same = volume.name === path || Math.abs(volume.used - used) <= size / 100;
					return same ? [volume.pct] : [];
				})
		);
		// Deux Glances qui se contredisent : aucun ne fait foi.
		if (new Set(found.map(Math.round)).size === 1) fill[name] = found[0];
	}
	return fill;
}

/**
 * Le nom d'un processus ; une VM de Proxmox (`kvm … -id 100`) prend son numéro, sans quoi toutes s'appellent kvm.
 * @param {any} process
 */
function processName(process) {
	const name = String(process?.name ?? '?');
	const line = Array.isArray(process?.cmdline)
		? process.cmdline.join(' ')
		: String(process?.cmdline ?? '');
	const vm = name === 'kvm' ? /(?:^| )-id (\d+)/.exec(line)?.[1] : undefined;
	return vm ? `kvm · VM ${vm}` : name;
}

/**
 * Le TOP : les processus qui consomment le plus, CPU d'abord.
 * @param {any[]} processes
 * @param {'cpu' | 'mem'} [by]
 */
export function mapTop(processes, by = 'cpu') {
	const rows = list(processes).map((process) => ({
		pid: num(process?.pid),
		name: processName(process),
		user: process?.username ? String(process.username) : '',
		cpu: num(process?.cpu_percent) ?? 0,
		mem: num(process?.memory_percent) ?? 0,
		rss: num(process?.memory_info?.rss) ?? num(list(process?.memory_info)[0])
	}));
	rows.sort((a, b) => (by === 'mem' ? b.mem - a.mem : b.cpu - a.cpu || b.mem - a.mem));
	return rows.slice(0, TOP_COUNT);
}

/**
 * La première réponse de Glances après un moment sans question est souvent fausse : chaque cœur à 100 % ou
 * presque (il mesure sur un instant trop court), le total à 0 ou à 100. Elle est relue ; une machine
 * vraiment pleine le reste à la relecture, et c'est celle-ci qui compte.
 * @param {any} percpu
 */
export const isWarmup = (percpu) =>
	list(percpu).length > 1 && list(percpu).every((item) => (num(item?.total) ?? 0) >= 99);
/** Le temps de laisser Glances mesurer pour de bon : il garde une réponse 2 s (son rythme par défaut). */
const WARMUP_MS = 2100;

/** Les extensions lues pour les cartes. */
const PLUGINS = [
	'system',
	'cpu',
	'percpu',
	'core',
	'mem',
	'memswap',
	'load',
	'fs',
	'network',
	'diskio',
	'sensors',
	'uptime',
	'raid'
];

/**
 * @param {{ url: string, login?: string, insecure?: boolean }} config
 * @param {ReturnType<typeof import('./json.js').jsonClient>} json
 */
export function createGlances(config, json) {
	const history = keptHistory(`glances:${config.url}`);
	const base = config.url.replace(/\/+$/, '');
	/** @type {Record<string, string>} */
	const headers = config.login
		? (() => {
				const { user, password } = splitLogin(config.login);
				return { Authorization: basicAuth(user, password) };
			})()
		: {};
	/** @type {Promise<string> | undefined} */
	let version;
	/** La version de l'API : 4, sinon 3. Redemandée si Glances ne répondait pas. */
	const api = () => {
		version ??= json(`${base}/api/4/pluginslist`, {
			headers,
			insecure: config.insecure,
			label: 'Glances'
		})
			.then(() => `${base}/api/4`)
			.catch(() =>
				json(`${base}/api/3/pluginslist`, {
					headers,
					insecure: config.insecure,
					label: 'Glances'
				}).then(() => `${base}/api/3`)
			);
		version.catch(() => (version = undefined));
		return version;
	};
	/** @param {string} plugin */
	const read = async (plugin) =>
		json(`${await api()}/${plugin}`, {
			headers,
			insecure: config.insecure,
			label: 'Glances',
			timeoutMs: 4000
		});
	/** Plusieurs extensions à la fois ; une qui manque (pas de capteurs, pas de RAID) reste vide. */
	const readAll = async (/** @type {string[]} */ plugins) => {
		await api();
		const values = await Promise.all(plugins.map((plugin) => read(plugin).catch(() => null)));
		if (values.every((value) => value === null)) throw new Error(t('Glances ne répond pas'));
		return Object.fromEntries(plugins.map((plugin, i) => [plugin, values[i]]));
	};

	/**
	 * Toutes ces extensions ; une première réponse fausse (`isWarmup`) fait relire le processeur un peu plus tard.
	 * @param {string[]} plugins
	 */
	const readFresh = async (plugins) => {
		const data = await readAll(plugins);
		if (isWarmup(data.percpu)) {
			await new Promise((resolve) => setTimeout(resolve, WARMUP_MS));
			Object.assign(data, await readAll(['cpu', 'percpu']));
		}
		return data;
	};

	return {
		async node() {
			const data = await readFresh(PLUGINS);
			const temps = readTemperatures(data.sensors);
			const series = history.record(Date.now(), {
				ram: num(data.mem?.percent),
				io: num(data.cpu?.iowait),
				cpuTemp: temps.cpu,
				diskTemp: temps.disk
			});
			return mapGlancesNode(data, series);
		},
		async storage() {
			const [fs, raid] = await Promise.all([
				// 400 : Glances tourne sans ce module. Toute autre erreur est une lecture ratée, pas « aucun disque ».
				read('fs').catch((error) => {
					if (error.status === 400) return null;
					throw error;
				}),
				read('raid').catch(() => null)
			]);
			if (!fs && !raid) throw new Error(t('Glances ne répond pas'));
			return mapGlancesStorage({ fs, raid });
		},
		/** Le relevé de fond de la carte Ressources : CPU, RAM et attente disque, en %, et les cœurs des crêtes. */
		async sample() {
			const { cpu, percpu, mem } = await readFresh(['cpu', 'percpu', 'mem']);
			const loads = list(percpu).map((item) => num(item?.total) ?? 0);
			return {
				cpu: loads.length ? loads.reduce((a, b) => a + b, 0) / loads.length : num(cpu?.total),
				ram: num(mem?.percent),
				io: num(cpu?.iowait),
				cores: loads.length ? loads : null
			};
		},
		/** Le nom de la machine et sa description, pour la carte Ressources. */
		async about() {
			const node = mapGlancesNode(await readAll(['system', 'core', 'mem']));
			return { name: node.name, note: node.spec };
		},
		/** Le débit de chaque interface réelle, pour le bloc INTERFACES de la carte Débit. */
		async links() {
			return readLinks(await read('network'));
		},
		/**
		 * Par CPU, les premiers selon Glances (`processlist/top/N`, v4 : quelques Ko au lieu de la liste
		 * entière, des centaines de Ko sur un hôte chargé) ; par RAM, ou en v3, la liste entière.
		 * @param {'cpu' | 'mem'} [by]
		 */
		async top(by = 'cpu') {
			const short =
				by === 'cpu' ? await read(`processlist/top/${TOP_COUNT * 2}`).catch(() => null) : null;
			return mapTop(Array.isArray(short) ? short : await read('processlist'), by);
		}
	};
}
