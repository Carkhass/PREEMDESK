import { formatBytes, formatRate, formatShare, formatUptime, ratio } from '#lib/format.js';
import { openAddress } from '#lib/config/open-address.js';
import { t } from '#lib/i18n/t.js';
import { ipOfUrl, pickAddress } from './graph.js';
import { lastTask, mapBackups, vzdumpLog } from './backups.js';
import { mapProxmoxDisks, proxmoxDiskFill } from './disks.js';

const STATUS_TTL_MS = 3000;
const RRD_TTL_MS = 60000;
/**
 * Une courbe garde `TRAFFIC_POINTS` points : sur 24 h, un point vaut 15 min. La relire chaque minute
 * (1 440 points, près de 700 Ko pour le nœud) n'apporterait rien.
 * @type {Record<string, number>}
 */
const RRD_TTL_BY_TIMEFRAME = {
	hour: RRD_TTL_MS,
	day: 5 * 60000,
	week: 30 * 60000,
	month: 30 * 60000,
	year: 30 * 60000
};
/** @param {string} timeframe */
export const rrdTtl = (timeframe) => RRD_TTL_BY_TIMEFRAME[timeframe] ?? RRD_TTL_MS;
const DISCOVERY_TTL_MS = 300000;
/** Les sauvegardes changent une fois par jour au plus : la liste d'un stockage se relit toutes les 5 min. */
const BACKUP_TTL_MS = 300000;
/** La liste des disques lance smartctl sur chacun : relue toutes les 30 min, comme un disque change d'état. */
const DISKS_TTL_MS = 30 * 60000;
/** Les tâches vzdump relues : assez pour remonter à une sauvegarde mensuelle à côté d'une quotidienne. */
const BACKUP_TASKS = 50;
/** Les journaux des tâches finies, lus une fois : `url|upid` → leurs sauvegardes. */
/** @type {Map<string, ReturnType<typeof vzdumpLog>>} */
const TASK_LOGS = new Map();
const WARN_PERCENT = 85;
const HOT_CELSIUS = 80;
/** Les points d'une courbe de la carte Ressources, quelle que soit la durée. */
export const TRAFFIC_POINTS = 96;
/** @type {Record<string, string>} */
const RANGE_TIMEFRAMES = {
	'1h': 'hour',
	'12h': 'day',
	'24h': 'day',
	'1w': 'week',
	'1m': 'month',
	'1y': 'year'
};

/**
 * Valeur d'une ligne d'historique, en pourcentage de `total` ; absente si le point manque.
 * @param {any[]} points
 * @param {(point: any) => unknown} pick
 */
const history = (points, pick) =>
	points.map((point) => {
		const value = pick(point);
		return typeof value === 'number' && Number.isFinite(value) ? value : null;
	});

/** @param {unknown} fraction */
const toPercent = (fraction) => (typeof fraction === 'number' ? fraction * 100 : null);

/** @param {Parameters<typeof mapNode>[3]} temps */
function temperatureMetrics(temps) {
	if (temps?.cpu == null) return [];
	/**
	 * @param {string} label
	 * @param {number} value
	 * @param {(number | null)[]} points
	 * @param {string} color
	 */
	const metric = (label, value, points, color) => ({
		label,
		value: `${Math.round(value)} °C`,
		pct: value,
		color,
		warn: value >= HOT_CELSIUS,
		history: points
	});
	return [
		metric('cpu temp', temps.cpu, temps.cpuHistory, 'var(--acc)'),
		...(temps.disk == null
			? []
			: [metric(temps.diskLabel, temps.disk, temps.diskHistory, 'var(--color-violet)')])
	];
}

/**
 * Qui occupe la RAM de l'hôte : chaque invité en marche, l'hôte (le reste de ce qui est utilisé), le
 * cache du noyau quand Node Exporter le donne, puis le libre. Des invités qui déclarent plus que
 * l'utilisé (un ballon, une VM sans agent) sont ramenés à lui.
 * @param {any} status `/nodes/{n}/status`
 * @param {any[]} resources `/cluster/resources?type=vm`
 * @param {string} node
 * @param {number | null | undefined} cache
 * @returns {{ name: string, bytes: number, kind: 'guest' | 'host' | 'cache' | 'free' }[] | null}
 */
export function ramParts(status, resources, node, cache) {
	const total = status.memory?.total;
	if (!total) return null;
	const used = Math.min(status.memory?.used ?? 0, total);
	const guests = resources
		.filter((guest) => guest.node === node && guest.status === 'running' && !guest.template)
		.sort((a, b) => (b.mem ?? 0) - (a.mem ?? 0))
		.map((guest) => ({
			name: String(guest.name ?? guest.vmid),
			bytes: Math.max(0, guest.mem ?? 0)
		}));
	const declared = guests.reduce((sum, guest) => sum + guest.bytes, 0);
	const scale = declared > used ? used / declared : 1;
	const kernel = Math.min(Math.max(0, cache ?? 0), total - used);
	return [
		...guests.map((guest) => ({
			...guest,
			bytes: guest.bytes * scale,
			kind: /** @type {const} */ ('guest')
		})),
		{ name: t('hôte'), bytes: used - declared * scale, kind: /** @type {const} */ ('host') },
		...(kernel
			? [{ name: t('cache du noyau'), bytes: kernel, kind: /** @type {const} */ ('cache') }]
			: []),
		{ name: t('libre'), bytes: total - used - kernel, kind: /** @type {const} */ ('free') }
	];
}

/**
 * Lit l'état d'un cluster Proxmox (quorum, nœuds, HA, migrations en cours) en lecture seule (`PVEAuditor`).
 * Renvoie `null` si l'hôte est isolé (pas de cluster ou un seul nœud).
 * @param {any[]} clusterStatus `/cluster/status`
 * @param {any[]} [haStatus] `/cluster/ha/status/current`
 * @param {any[]} [nodeResources] `/cluster/resources?type=node`
 * @param {any[]} [vmResources] `/cluster/resources?type=vm`
 * @param {any[]} [tasks] `/cluster/tasks`
 */
export function mapCluster(
	clusterStatus,
	haStatus = [],
	nodeResources = [],
	vmResources = [],
	tasks = []
) {
	if (!Array.isArray(clusterStatus)) return null;
	const clusterRow = clusterStatus.find((item) => item?.type === 'cluster');
	const nodeRows = clusterStatus.filter((item) => item?.type === 'node' && item?.name);
	if (!clusterRow || nodeRows.length < 2) return null;

	const clusterName = String(clusterRow.name ?? 'CLUSTER').toUpperCase();
	const byNode = new Map(
		(Array.isArray(nodeResources) ? nodeResources : [])
			.filter((item) => item?.node)
			.map((item) => [String(item.node), item])
	);
	/** @type {Map<string, { running: number, total: number }>} */
	const guestsByNode = new Map();
	/** @type {Map<string, string>} */
	const guestNameBySid = new Map();
	for (const guest of Array.isArray(vmResources) ? vmResources : []) {
		if (!guest || guest.template) continue;
		const host = String(guest.node ?? '');
		if (host) {
			const bucket = guestsByNode.get(host) ?? { running: 0, total: 0 };
			bucket.total += 1;
			if (guest.status === 'running') bucket.running += 1;
			guestsByNode.set(host, bucket);
		}
		const prefix = guest.type === 'lxc' ? 'ct' : 'vm';
		if (guest.vmid != null) {
			guestNameBySid.set(`${prefix}:${guest.vmid}`, String(guest.name ?? guest.vmid));
		}
	}

	/** @type {Map<string, { id: string, name: string, state: string }[]>} */
	const haByNode = new Map();
	const haServices = (Array.isArray(haStatus) ? haStatus : []).filter(
		(item) => item?.type === 'service' && item?.sid
	);
	for (const svc of haServices) {
		const sid = String(svc.sid);
		const nodeName = String(svc.node ?? '');
		const entry = {
			id: sid,
			name: guestNameBySid.get(sid) ?? sid,
			state: String(svc.state ?? 'unknown')
		};
		if (nodeName) {
			const list = haByNode.get(nodeName) ?? [];
			list.push(entry);
			haByNode.set(nodeName, list);
		}
	}

	const migrations = (Array.isArray(tasks) ? tasks : [])
		.filter((task) => task && !task.endtime && /migrate/i.test(String(task.type ?? '')))
		.map((task) => {
			const id = String(task.id ?? '');
			const kind = /vz|ct|lxc/i.test(String(task.type ?? '')) ? 'ct' : 'vm';
			const guest =
				guestNameBySid.get(`${kind}:${id}`) ??
				(id ? `${kind.toUpperCase()} ${id}` : String(task.type));
			return {
				id: String(task.upid ?? id),
				guest,
				from: String(task.node ?? '').toUpperCase()
			};
		});

	const nodes = nodeRows.map((row) => {
		const name = String(row.name);
		const res = byNode.get(name);
		const online = Boolean(row.online) && res?.status !== 'offline';
		const cpu = online && typeof res?.cpu === 'number' ? Math.round(res.cpu * 100) : 0;
		const ram = online ? Math.round(ratio(res?.mem, res?.maxmem)) : 0;
		const ramDetail = online && res?.maxmem ? formatShare(res.mem, res.maxmem) : null;
		const uptime = online && res?.uptime ? formatUptime(res.uptime) : null;
		const counts = guestsByNode.get(name);
		const ha = haByNode.get(name) ?? [];
		return {
			id: `${clusterName.toLowerCase()}:${name.toLowerCase()}`,
			name: name.toUpperCase(),
			node: name,
			online,
			cpu,
			ram,
			ramDetail,
			uptime,
			guests: counts?.total ? `${counts.running}/${counts.total}` : null,
			ha
		};
	});

	const votes = nodes.filter((item) => item.online).length;
	const expected = Number(clusterRow.nodes) || nodes.length;
	return {
		name: clusterName,
		quorate: Boolean(clusterRow.quorate),
		votes,
		expected,
		haTotal: haServices.length,
		haOk: haServices.filter((svc) => svc.state === 'started').length,
		migrations,
		nodes
	};
}

/**
 * L'identité d'un cluster, la même lue de chacun de ses nœuds ; `null` pour un hôte seul. Le nom ne suffit pas :
 * les adresses des nœuds distinguent deux clusters homonymes.
 * @param {any[] | null} clusterStatus `/cluster/status`
 */
export function clusterIdentity(clusterStatus) {
	const cluster = clusterStatus?.find((item) => item?.type === 'cluster');
	if (!cluster) return null;
	const nodes = clusterStatus?.filter((item) => item?.type === 'node') ?? [];
	return {
		name: String(cluster.name),
		nodes: nodes.map((item) => `${item.name}@${item.ip ?? ''}`).sort()
	};
}

/**
 * @param {any} status `/nodes/{n}/status`
 * @param {any[]} rrd `/nodes/{n}/rrddata`, sur une heure
 * @param {string} node
 * @param {Awaited<ReturnType<ReturnType<typeof import('./sensors.js').createSensors>>>} [temps]
 * @param {any[]} [resources] `/cluster/resources?type=vm`, pour la RAM des invités
 */
export function mapNode(status, rrd, node, temps = null, resources = []) {
	const ram = ratio(status.memory?.used, status.memory?.total);
	const swap = ratio(status.swap?.used, status.swap?.total);
	const root = ratio(status.rootfs?.used, status.rootfs?.total);
	const wait = Math.max(0, (status.wait ?? 0) * 100);
	const last = rrd.findLast((point) => typeof point.netin === 'number') ?? {};
	const version = String(status.pveversion ?? '').match(/pve-manager\/(\d+\.\d+)/)?.[1];
	const short = { short: true };

	return {
		name: node.toUpperCase(),
		// Le système d'abord, puis cœurs et mémoire : la fiche se lit pareil d'une source à l'autre.
		spec: [
			version ? `Proxmox VE ${version}` : 'Proxmox VE',
			status.cpuinfo ? `${status.cpuinfo.cores}c/${status.cpuinfo.cpus}t` : null,
			formatBytes(status.memory?.total)
		]
			.filter(Boolean)
			.join(' · '),
		uptime: formatUptime(status.uptime),
		cpu: Math.round((status.cpu ?? 0) * 100),
		ram: Math.round(ram),
		// Les gigaoctets vont dans l'anneau de la RAM : une barre de plus en dessous ferait doublon.
		ramDetail: formatShare(status.memory?.used, status.memory?.total),
		// La dernière heure de la RAM, pour sa vue en niveau.
		ramHistory: history(rrd, (p) => (p.memtotal ? (p.memused / p.memtotal) * 100 : null)),
		// Pour l'oscilloscope et les crêtes : l'API de Proxmox n'a que le total, Node Exporter chaque cœur.
		cores: temps?.cores ?? null,
		ramParts: ramParts(status, resources, node, temps?.cache),
		metrics: [
			...temperatureMetrics(temps),
			{
				label: 'swap',
				value: `${formatBytes(status.swap?.used, short)} / ${formatBytes(status.swap?.total, short)}`,
				pct: swap,
				color: 'var(--acc)',
				warn: swap >= WARN_PERCENT,
				history: history(rrd, (p) => (p.swaptotal ? (p.swapused / p.swaptotal) * 100 : null))
			},
			// Sans sonde, ces deux mesures prennent la place des températures.
			...(temps?.cpu == null
				? [
						{
							label: t('attente i/o'),
							value: `${wait.toFixed(1)} %`,
							pct: wait,
							color: 'var(--color-pink)',
							warn: wait >= WARN_PERCENT,
							history: history(rrd, (p) => toPercent(p.iowait))
						},
						{
							label: t('disque système'),
							value: `${formatBytes(status.rootfs?.used, short)} / ${formatBytes(status.rootfs?.total, short)}`,
							pct: root,
							color: 'var(--color-violet)',
							warn: root >= WARN_PERCENT,
							history: history(rrd, (p) => (p.roottotal ? (p.rootused / p.roottotal) * 100 : null))
						}
					]
				: [])
		],
		net: `↓ ${formatRate(last.netin)} · ↑ ${formatRate(last.netout)}`,
		pressure: `load ${status.loadavg?.[0] ?? '—'} · io ${wait.toFixed(1)}%`
	};
}

/**
 * @param {any[]} resources `/cluster/resources?type=vm`
 * @param {string | null} href
 */
export function mapGuests(resources, href) {
	const guests = resources
		.filter((guest) => !guest.template)
		.sort((a, b) => a.vmid - b.vmid)
		.map((guest) => ({
			id: String(guest.vmid),
			kind: guest.type === 'qemu' ? 'VM' : 'LXC',
			name: guest.name ?? String(guest.vmid),
			status: guest.status,
			// Dans un cluster, pas toujours celui de la source (`cluster.js`).
			node: guest.node,
			cores: guest.maxcpu ?? 0,
			mem: formatBytes(guest.maxmem),
			cpu: Math.round((guest.cpu ?? 0) * 100),
			memPct: ratio(guest.mem, guest.maxmem),
			// Trafic cumulé de l'invité : tout compris (NFS, VPN…), jamais le débit d'un lien.
			netTotal: (guest.netin ?? 0) + (guest.netout ?? 0)
		}));
	return { href, guests };
}

/**
 * @param {any[]} storages `/nodes/{n}/storage`
 * @param {string[]} [only] Volumes à garder, tous par défaut.
 */
export function mapStorage(storages, only) {
	const volumes = storages
		.filter((s) => s.enabled !== 0 && s.active && s.total > 0)
		.filter((s) => !only || only.includes(s.storage))
		.sort((a, b) => a.storage.localeCompare(b.storage))
		.map((s, i) => {
			const pct = ratio(s.used, s.total);
			return {
				name: s.storage,
				value: `${formatBytes(s.used)} / ${formatBytes(s.total)}`,
				pct,
				alert: pct >= WARN_PERCENT,
				color: pct >= WARN_PERCENT ? 'var(--color-warn)' : i % 2 ? 'var(--sec)' : 'var(--acc)'
			};
		});
	return { note: `${volumes.length} volume${volumes.length > 1 ? 's' : ''}`, volumes };
}

/**
 * Les trois courbes de la carte Ressources, ramenées à `TRAFFIC_POINTS` points.
 * @param {any[]} allPoints Un historique `rrddata`, sur la période demandée
 * @param {string} range
 * @param {{ cpu: (p: any) => unknown, ram: (p: any) => unknown, io: (p: any) => unknown }} pick
 */
function trafficSeries(allPoints, range, pick) {
	// Proxmox n'a pas de période de 12 h : on garde la fin de celle de 24 h.
	const lastTime = allPoints.at(-1)?.time ?? 0;
	const rrd = range === '12h' ? allPoints.filter((p) => p.time >= lastTime - 43200) : allPoints;
	return {
		cpu: reduceSeries(history(rrd, pick.cpu), TRAFFIC_POINTS),
		ram: reduceSeries(history(rrd, pick.ram), TRAFFIC_POINTS),
		io: reduceSeries(history(rrd, pick.io), TRAFFIC_POINTS),
		// Le maximum d'une tranche de temps en est la fin : l'heure reste exacte.
		times: reduceSeries(
			history(rrd, (p) => p.time),
			TRAFFIC_POINTS
		)
	};
}

/**
 * @param {any[]} allPoints `/nodes/{n}/rrddata`, sur la période demandée
 * @param {any} status `/nodes/{n}/status`
 * @param {string} [range]
 * @param {string} [node] La machine relevée : la carte dit de qui sont ces courbes.
 */
export function mapTraffic(allPoints, status, range = '24h', node = '') {
	return {
		range,
		name: node.toUpperCase(),
		kind: t('nœud'),
		...trafficSeries(allPoints, range, {
			cpu: (p) => toPercent(p.cpu),
			ram: (p) => (p.memtotal ? (p.memused / p.memtotal) * 100 : null),
			// Proxmox donne la pression déjà en pourcentage, contrairement à `iowait` (0 à 1).
			io: (p) => p.pressureiosome ?? toPercent(p.iowait)
		}),
		note: `swap ${formatBytes(status.swap?.used, { short: true })}`
	};
}

/**
 * La charge d'un invité. Son CPU se compte sur les cœurs qu'il a reçus, pas sur ceux du nœud : une VM
 * à 2 cœurs qui en occupe un est à 50 %. Avant Proxmox 9, un invité n'a pas de pression i/o.
 * @param {any[]} allPoints `/nodes/{n}/{qemu|lxc}/{vmid}/rrddata`, sur la période demandée
 * @param {any} guest Son entrée de `/cluster/resources`
 * @param {string} [range]
 */
export function mapGuestTraffic(allPoints, guest, range = '24h') {
	const kind = guest.type === 'qemu' ? 'VM' : 'LXC';
	const series = trafficSeries(allPoints, range, {
		cpu: (p) => toPercent(p.cpu),
		ram: (p) => (p.maxmem ? (p.mem / p.maxmem) * 100 : null),
		io: (p) => p.pressureiosome
	});
	return {
		range,
		name: String(guest.name ?? guest.vmid).toUpperCase(),
		kind,
		...series,
		// Sans aucun relevé de pression, la courbe n'est pas tracée : pas de ligne plate trompeuse.
		io: series.io.some((value) => value !== null) ? series.io : null,
		note: [
			`${kind} ${guest.vmid}`,
			guest.maxcpu ? t({ one: '{n} cœur', other: '{n} cœurs' }, { n: guest.maxcpu }) : null,
			guest.maxmem ? formatBytes(guest.maxmem) : null
		]
			.filter(Boolean)
			.join(' · ')
	};
}

/**
 * Les machines qu'une source Proxmox propose à la carte Ressources : son nœud, puis ses invités.
 * Les identifiants restent ceux de la source : la carte y ajoute le nom de la source.
 * @param {string} node
 * @param {any[]} resources `/cluster/resources?type=vm`
 * @returns {{ id: string, name: string, kind: string, running: boolean, node?: string }[]}
 */
export function mapMachines(node, resources) {
	return [
		{ id: '', name: node.toUpperCase(), kind: t('nœud'), running: true },
		...resources
			.filter((guest) => !guest.template)
			.sort((a, b) => a.vmid - b.vmid)
			.map((guest) => ({
				id: String(guest.vmid),
				name: String(guest.name ?? guest.vmid).toUpperCase(),
				kind: guest.type === 'qemu' ? 'VM' : 'LXC',
				running: guest.status === 'running',
				node: guest.node
			}))
	];
}

/**
 * Ramène une longue série à `count` points en gardant le maximum de chaque tranche : un pic
 * reste visible.
 * @param {(number | null)[]} values
 * @param {number} count
 */
export function reduceSeries(values, count) {
	if (values.length <= count) return values;
	return Array.from({ length: count }, (_, i) => {
		const slice = values
			.slice(Math.floor((i * values.length) / count), Math.floor(((i + 1) * values.length) / count))
			.filter((value) => value !== null);
		return slice.length ? Math.max(...slice) : null;
	});
}

/**
 * Client en lecture seule. Le token ne sort jamais d'ici : les erreurs ne citent que le code.
 * @param {{ url: string, node: string, token: string, insecure?: boolean, href?: string, storages?: string[] }} options
 * @param {typeof import('./http.server.js').request} request
 * @param {ReturnType<typeof import('./sensors.js').createSensors>} [readSensors]
 * @param {(identity: ReturnType<typeof clusterIdentity> | false | undefined) => void} [onCluster] Reçoit
 * l'identité du cluster à chaque lecture des invités : `false` refusée au jeton, `undefined` lecture ratée.
 */
export function createProxmox(options, request, readSensors, onCluster) {
	const { url, node, token, insecure = false } = options;
	/** @type {Map<string, { at: number, value: Promise<any> }>} */
	const cache = new Map();

	/** @param {string} path */
	const fetchData = (path) =>
		request(`${url}/api2/json${path}`, {
			headers: { Authorization: `PVEAPIToken=${token}` },
			insecure
		}).then(({ status, body }) => {
			if (status !== 200)
				throw new Error(t('Proxmox a répondu HTTP {status}', { status }), { cause: status });
			return JSON.parse(body).data;
		});

	/**
	 * @param {string} path
	 * @param {number} ttl
	 */
	function get(path, ttl) {
		const hit = cache.get(path);
		if (hit && Date.now() - hit.at < ttl) return hit.value;
		const value = fetchData(path);
		cache.set(path, { at: Date.now(), value });
		value.catch(() => cache.delete(path));
		return value;
	}

	const nodePath = `/nodes/${encodeURIComponent(node)}`;
	const status = () => get(`${nodePath}/status`, STATUS_TTL_MS);
	/** @param {string} timeframe */
	const rrd = (timeframe) =>
		get(`${nodePath}/rrddata?timeframe=${timeframe}&cf=AVERAGE`, rrdTtl(timeframe));

	const hostIp = ipOfUrl(url);

	/** Le remplissage de chaque disque physique, déduit de ce que portent ses partitions (`proxmoxDiskFill`). */
	async function drives() {
		const [disks, lvm, thin, pools, storages, info] = await Promise.all([
			get(`${nodePath}/disks/list?include-partitions=1&skipsmart=1`, DISCOVERY_TTL_MS),
			get(`${nodePath}/disks/lvm`, DISCOVERY_TTL_MS).catch(() => null),
			get(`${nodePath}/disks/lvmthin`, RRD_TTL_MS).catch(() => []),
			get(`${nodePath}/disks/zfs`, RRD_TTL_MS).catch(() => []),
			get(`${nodePath}/storage`, RRD_TTL_MS).catch(() => []),
			status()
		]);
		const zfs = await Promise.all(
			(pools ?? []).map(async (/** @type {any} */ pool) => ({
				pool,
				tree: await get(
					`${nodePath}/disks/zfs/${encodeURIComponent(pool.name)}`,
					DISCOVERY_TTL_MS
				).catch(() => null)
			}))
		);
		return proxmoxDiskFill({ disks, lvm, thin, zfs, storages, rootfs: info.rootfs }).map(
			(disk) => ({
				...disk,
				warn: disk.pct !== null && disk.pct >= WARN_PERCENT
			})
		);
	}

	/**
	 * Adresses des invités. Une VM sans agent invité n'en donne simplement pas.
	 * @returns {Promise<Record<string, string>>}
	 */
	async function addresses() {
		const resources = await get('/cluster/resources?type=vm', STATUS_TTL_MS);
		const running = resources.filter(
			(/** @type {any} */ guest) => !guest.template && guest.status === 'running'
		);
		const pairs = await Promise.all(
			running.map(async (/** @type {any} */ guest) => {
				try {
					const list =
						guest.type === 'qemu'
							? (
									await get(
										`${nodePath}/qemu/${guest.vmid}/agent/network-get-interfaces`,
										DISCOVERY_TTL_MS
									)
								).result
							: await get(`${nodePath}/lxc/${guest.vmid}/interfaces`, DISCOVERY_TTL_MS);
					const found = list.flatMap((/** @type {any} */ item) =>
						item.name === 'lo'
							? []
							: item.inet
								? [item.inet]
								: (item['ip-addresses'] ?? []).map((/** @type {any} */ a) => a['ip-address'])
					);
					return [String(guest.vmid), pickAddress(found, hostIp)];
				} catch {
					return [String(guest.vmid), ''];
				}
			})
		);
		return Object.fromEntries(pairs.filter(([, ip]) => ip));
	}

	/** L'identité du cluster, pour rapprocher ses sources (`cluster.js`), relue avec les invités. */
	async function identify() {
		// Un jeton sans Sys.Audit ne la lit pas : ses invités ne se rapprochent alors d'aucune autre source.
		onCluster?.(
			await get('/cluster/status', DISCOVERY_TTL_MS).then(clusterIdentity, (error) =>
				error.cause === 403 ? /** @type {const} */ (false) : undefined
			)
		);
	}

	return {
		hostIp,
		addresses,
		/** @returns {Promise<string>} */
		gateway: async () => {
			const interfaces = await get(`${nodePath}/network`, DISCOVERY_TTL_MS);
			return interfaces.find((/** @type {any} */ item) => item.gateway)?.gateway ?? '';
		},
		/**
		 * Partages réseau déclarés dans Proxmox.
		 * @returns {Promise<{ name: string, type: string, server: string }[]>}
		 */
		shares: async () => {
			const storages = await get('/storage', DISCOVERY_TTL_MS);
			return storages
				.filter((/** @type {any} */ item) => item.server)
				.map((/** @type {any} */ item) => ({
					name: item.storage,
					type: item.type === 'cifs' ? 'smb' : item.type,
					server: item.server
				}));
		},
		node: async () => {
			const [nodeStatus, points, temps, vms, driveList, clusterStatus] = await Promise.all([
				status(),
				rrd('hour'),
				readSensors?.() ?? Promise.resolve(null),
				get('/cluster/resources?type=vm', STATUS_TTL_MS).catch(() => []),
				// Un jeton sans Sys.Audit ne lit pas les disques : la carte garde le reste.
				drives().catch(() => null),
				get('/cluster/status', STATUS_TTL_MS).catch(() => null)
			]);
			const isCluster =
				Array.isArray(clusterStatus) &&
				clusterStatus.some((item) => item?.type === 'cluster') &&
				clusterStatus.filter((item) => item?.type === 'node').length > 1;
			let cluster = null;
			if (isCluster) {
				const [haStatus, nodeResources, tasks] = await Promise.all([
					get('/cluster/ha/status/current', STATUS_TTL_MS).catch(() => []),
					get('/cluster/resources?type=node', STATUS_TTL_MS).catch(() => []),
					get('/cluster/tasks', STATUS_TTL_MS).catch(() => [])
				]);
				cluster = mapCluster(clusterStatus, haStatus, nodeResources, vms, tasks);
			}
			return {
				...mapNode(nodeStatus, points, node, temps ?? null, vms),
				drives: driveList,
				href: openAddress(options),
				...(cluster ? { cluster } : {})
			};
		},
		/** La sortie du nœud, la dernière minute de son rrd : octets par seconde reçus et envoyés. */
		link: async () => {
			const last = (await rrd('hour')).findLast(
				(/** @type {any} */ point) => typeof point.netin === 'number'
			);
			return { down: last?.netin ?? null, up: last?.netout ?? null };
		},
		guests: async () => {
			const [resources] = await Promise.all([
				get('/cluster/resources?type=vm', STATUS_TTL_MS),
				identify()
			]);
			return mapGuests(resources, openAddress(options));
		},
		/** Les volumes seuls : le graphe n'attend pas les disques des autres hôtes, longs à lire (SMART). */
		volumes: async () =>
			mapStorage(await get(`${nodePath}/storage`, RRD_TTL_MS), options.storages).volumes,
		/**
		 * Où se trouve chaque volume qui a un dossier : sur ce nœud et, en NFS, sur son serveur (`glancesFill`).
		 * L'adresse de la source n'est celle du nœud que si c'est lui qui répond, pas un autre du cluster.
		 * @returns {Promise<{ name: string, used: number, size: number, spots: { host: string, path: string }[] }[]>}
		 */
		mounts: async () => {
			const [storages, declared, members] = await Promise.all([
				get(`${nodePath}/storage`, RRD_TTL_MS),
				get('/storage', DISCOVERY_TTL_MS),
				get('/cluster/status', DISCOVERY_TTL_MS).catch(() => [])
			]);
			const own = members.find(
				(/** @type {any} */ item) => item.type === 'node' && item.name === node
			);
			const host = (own?.local && hostIp) || own?.ip;
			return storages.flatMap((/** @type {any} */ item) => {
				const place = declared.find((/** @type {any} */ one) => one.storage === item.storage);
				const spots = [
					{ host, path: place?.path },
					{ host: place?.server, path: place?.export }
				].filter((spot) => spot.host && spot.path);
				return spots.length
					? [{ name: item.storage, used: item.used, size: item.total, spots }]
					: [];
			});
		},
		storage: async () => {
			const [storages, disks] = await Promise.all([
				get(`${nodePath}/storage`, RRD_TTL_MS),
				// Un jeton sans Sys.Audit, ou un smartctl qui traîne : la carte garde ses volumes, sans disques.
				get(`${nodePath}/disks/list`, DISKS_TTL_MS).catch(() => null)
			]);
			const list = disks && mapProxmoxDisks(disks);
			// Les sondes ne donnent qu'une température de disque : celle du NVMe, s'il est seul de son espèce.
			const sensed = list && (await readSensors?.().catch(() => null));
			const nvme = list?.filter((/** @type {any} */ disk) => disk.name.startsWith('nvme')) ?? [];
			if (sensed?.disk != null && sensed.diskLabel === 'nvme temp' && nvme.length === 1) {
				nvme[0].temp = Math.round(sensed.disk);
			}
			return { ...mapStorage(storages, options.storages), disks: list };
		},
		/** @param {string} [range] */
		traffic: async (range = '24h') =>
			mapTraffic(await rrd(RANGE_TIMEFRAMES[range] ?? 'day'), await status(), range, node),
		/**
		 * Les sauvegardes, lues dans les journaux des tâches vzdump : la dernière de chaque invité, la dernière
		 * tâche, et la place du stockage visé par celle-ci.
		 * @param {number} [maxDays]
		 */
		backups: async (maxDays) => {
			const [tasks, resources, storages] = await Promise.all([
				get(`${nodePath}/tasks?typefilter=vzdump&limit=${BACKUP_TASKS}`, BACKUP_TTL_MS),
				get('/cluster/resources?type=vm', STATUS_TTL_MS),
				get(`${nodePath}/storage`, RRD_TTL_MS).catch(() => []),
				identify()
			]);
			const done = tasks.filter((/** @type {any} */ task) => task.endtime && task.status);
			/** @type {ReturnType<typeof vzdumpLog>[]} */
			const logs = [];
			// Un journal fini ne change plus : lu une fois, gardé ; quatre à la fois au premier relevé.
			for (let i = 0; i < done.length; i += 4) {
				logs.push(
					...(await Promise.all(
						done.slice(i, i + 4).map(async (/** @type {any} */ task) => {
							const key = `${url}|${task.upid}`;
							if (!TASK_LOGS.has(key)) {
								const lines = await fetchData(
									`${nodePath}/tasks/${encodeURIComponent(task.upid)}/log?limit=10000`
								);
								TASK_LOGS.set(key, vzdumpLog(lines, task.endtime * 1000));
							}
							return /** @type {ReturnType<typeof vzdumpLog>} */ (TASK_LOGS.get(key));
						})
					))
				);
			}
			const kept = new Set(done.map((/** @type {any} */ task) => `${url}|${task.upid}`));
			for (const key of TASK_LOGS.keys())
				if (key.startsWith(`${url}|`) && !kept.has(key)) TASK_LOGS.delete(key);
			const target = logs
				.map((log, i) => ({ storage: log.storage, end: done[i].endtime }))
				.filter((log) => log.storage)
				.sort((a, b) => b.end - a.end)[0]?.storage;
			const place = storages.find((/** @type {any} */ item) => item.storage === target);
			return mapBackups(
				logs.flatMap((log) => log.snapshots),
				{
					guests: resources
						.filter((/** @type {any} */ guest) => !guest.template)
						.map((/** @type {any} */ guest) => ({
							id: String(guest.vmid),
							kind: guest.type === 'qemu' ? 'vm' : 'ct',
							name: String(guest.name ?? guest.vmid),
							node: guest.node
						})),
					task: lastTask(done),
					store: place?.total
						? { used: Number(place.used) || 0, total: Number(place.total) }
						: null,
					maxDays
				}
			);
		},
		/** Le nœud et les invités, au choix de la carte Ressources. */
		machines: async () => {
			const [resources] = await Promise.all([
				get('/cluster/resources?type=vm', STATUS_TTL_MS),
				identify()
			]);
			return mapMachines(node, resources);
		},
		/**
		 * La charge d'un invité, lue sur le nœud qui l'héberge : dans une grappe, ce n'est pas toujours
		 * celui de la source.
		 * @param {string} vmid
		 * @param {string} [range]
		 */
		guestTraffic: async (vmid, range = '24h') => {
			const resources = await get('/cluster/resources?type=vm', STATUS_TTL_MS);
			const guest = resources.find(
				(/** @type {any} */ item) => String(item.vmid) === vmid && !item.template
			);
			if (!guest) throw new Error(t('Invité {vmid} introuvable', { vmid }));
			const kind = guest.type === 'qemu' ? 'qemu' : 'lxc';
			const timeframe = RANGE_TIMEFRAMES[range] ?? 'day';
			const points = await get(
				`/nodes/${encodeURIComponent(guest.node)}/${kind}/${guest.vmid}/rrddata?timeframe=${timeframe}&cf=AVERAGE`,
				rrdTtl(timeframe)
			);
			return mapGuestTraffic(points, guest, range);
		}
	};
}
