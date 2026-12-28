import { formatBytes, formatRate, formatShare, formatUptime, ratio } from '#lib/format.js';
import { openAddress } from '#lib/config/open-address.js';
import { t } from '#lib/i18n/t.js';
import { keptHistory } from './sensors.js';

/**
 * TrueNAS (SCALE, Community Edition 25.04 et plus), par son API JSON-RPC sur WebSocket (`/api/current`,
 * `truenas-rpc.server.js`) : l'API REST est dépréciée depuis 25.04 et retirée ensuite. Les mesures du
 * moment viennent de l'évènement `reporting.realtime` (toutes les 2 s environ), le reste de `system.info`,
 * `pool.query`, `disk.temperatures`, `app.query` et `vm.query`. Mêmes formes que Proxmox et Unraid.
 *
 * Non vérifié sur une vraie machine : noms de champs lus dans le code du middleware de TrueNAS.
 */

const WARN_PERCENT = 85;
const DISK_WARN_C = 50;
/** Couleurs des courbes de disques, dans l'ordre. */
const DISK_COLORS = ['var(--color-violet)', 'var(--color-pink)', 'var(--sec)', 'var(--acc)'];

/** @param {unknown} value */
const number = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null);

/**
 * La charge de chaque cœur (`cpu0`, `cpu1`…), en %, ou `null`.
 * @param {Record<string, any>} cpu `realtime.cpu`
 */
function truenasCores(cpu) {
	const cores = Object.keys(cpu)
		.filter((key) => /^cpu\d+$/.test(key))
		.sort((a, b) => Number(a.slice(3)) - Number(b.slice(3)))
		.map((key) => number(cpu[key]?.usage) ?? 0);
	return cores.length ? cores : null;
}

/**
 * La RAM comme le tableau de bord de TrueNAS : services (le reste), cache ZFS (ARC), libre.
 * @param {any} memory `reporting.realtime` › `memory`
 */
function truenasMemory(memory) {
	const total = number(memory?.physical_memory_total);
	const free = number(memory?.physical_memory_available);
	const arc = number(memory?.arc_size) ?? 0;
	if (!total || free === null) return null;
	const services = Math.max(0, total - free - arc);
	return { total, free, arc, services, pct: ratio(services, total) };
}

/**
 * La température de chaque disque : `disk.temperatures` rend `{ sda: 34 }`, ou un objet selon la version.
 * @param {any} temps
 * @returns {{ name: string, temp: number | null }[]}
 */
function diskTemperatures(temps) {
	return Object.entries(temps && typeof temps === 'object' ? temps : {})
		.map(([name, value]) => {
			const temp = number(value) ?? number(value?.temperature) ?? number(value?.temp);
			return { name, temp: temp === null ? null : Math.round(temp) };
		})
		.sort((a, b) => a.name.localeCompare(b.name));
}

/** La première interface montée, sinon la première. @param {any} interfaces */
function mainLink(interfaces) {
	const list = Object.values(interfaces && typeof interfaces === 'object' ? interfaces : {});
	return (
		list.find((/** @type {any} */ link) => link?.link_state === 'LINK_STATE_UP') ?? list[0] ?? {}
	);
}

/**
 * @typedef {{ info?: any, realtime?: any, pools?: any[], temps?: any, apps?: any[], vms?: any[] }} TrueNASData
 */

/**
 * La carte Hyperviseur.
 * @param {TrueNASData} data
 * @param {{ cpu?: (number | null)[], disks?: Record<string, (number | null)[]> }} [history]
 */
export function mapTrueNASNode(data, history) {
	const { info = {}, realtime = {}, pools = [] } = data ?? {};
	const cpu = realtime.cpu ?? {};
	const memory = truenasMemory(realtime.memory);
	const cpuTemp = number(cpu.cpu?.temp);
	const link = /** @type {any} */ (mainLink(realtime.interfaces));
	const cores = truenasCores(cpu);
	const bad = pools.filter((pool) => !pool?.healthy).length;
	return {
		name: String(info.hostname ?? 'truenas').toUpperCase(),
		spec: [
			info.version ? `TrueNAS ${String(info.version).replace(/^TrueNAS-/, '')}` : 'TrueNAS',
			info.cores ? `${info.physical_cores ?? info.cores}c/${info.cores}t` : null,
			formatBytes(number(info.physmem) ?? memory?.total)
		]
			.filter(Boolean)
			.join(' · '),
		uptime: formatUptime(number(info.uptime_seconds)),
		cpu: Math.round(number(cpu.cpu?.usage) ?? 0),
		ram: Math.round(memory?.pct ?? 0),
		ramDetail: memory ? formatShare(memory.services, memory.total) : null,
		cores,
		ramParts: memory && [
			{ name: 'services', bytes: memory.services, kind: 'host' },
			{ name: t('cache ZFS'), bytes: memory.arc, kind: 'cache' },
			{ name: t('libre'), bytes: memory.free, kind: 'free' }
		],
		metrics:
			cpuTemp === null
				? []
				: [
						{
							label: 'cpu temp',
							value: `${Math.round(cpuTemp)} °C`,
							pct: cpuTemp,
							color: 'var(--acc)',
							warn: cpuTemp >= 70,
							temp: true,
							history: history?.cpu
						}
					],
		disks: diskTemperatures(data?.temps).map((disk, i) => ({
			label: disk.name,
			value: disk.temp === null ? t('au repos') : `${disk.temp} °C`,
			pct: disk.temp ?? 0,
			color: DISK_COLORS[i % DISK_COLORS.length],
			warn: disk.temp !== null && disk.temp >= DISK_WARN_C,
			temp: disk.temp,
			history: history?.disks?.[disk.name]
		})),
		net: `↓ ${formatRate(number(link.received_bytes_rate))} · ↑ ${formatRate(number(link.sent_bytes_rate))}`,
		pressure: `${pools.length} pool${pools.length > 1 ? 's' : ''} · ${bad ? t('{n} en défaut', { n: bad }) : t('sains')}`
	};
}

/**
 * La carte Stockage : un volume par pool. Un pool en défaut (DEGRADED, FAULTED…) porte `problem` : alerte
 * critique.
 * @param {TrueNASData} data
 */
export function mapTrueNASStorage(data) {
	const pools = data?.pools ?? [];
	const volumes = pools.map((/** @type {any} */ pool, /** @type {number} */ i) => {
		const used = number(pool.allocated);
		const total = number(pool.size);
		const pct = ratio(used, total);
		const problem =
			pool.healthy === false ? String(pool.status ?? t('en défaut')).toLowerCase() : null;
		const share = `${formatBytes(used)} / ${formatBytes(total)}`;
		const alert = pct >= WARN_PERCENT || Boolean(problem);
		return {
			name: String(pool.name ?? '?'),
			value: problem ? `${problem} · ${share}` : share,
			pct,
			alert,
			...(problem ? { problem } : {}),
			color: alert ? 'var(--color-warn)' : i % 2 ? 'var(--sec)' : 'var(--acc)'
		};
	});
	const bad = volumes.filter((volume) => volume.problem).length;
	return {
		note: `${pools.length} pool${pools.length > 1 ? 's' : ''} · ${bad ? t('{n} en défaut', { n: bad }) : t('tout en ligne')}`,
		volumes,
		// shortcut: la température seule ; l'état SMART passe par les alertes de TrueNAS, à lire si un testeur en a besoin.
		disks: diskTemperatures(data?.temps).map((disk) => ({
			name: disk.name,
			model: '',
			health: null,
			temp: disk.temp,
			wear: null
		}))
	};
}

/**
 * La carte Invités : les VM puis les applications. TrueNAS ne donne ni CPU ni RAM par invité dans ces
 * listes : ces mesures restent absentes.
 * @param {TrueNASData} data
 * @param {string | null} href
 */
export function mapTrueNASGuests(data, href) {
	/** @param {string} kind @param {string} prefix */
	const guest = (kind, prefix) => (/** @type {any} */ item, /** @type {number} */ i) => ({
		id: `${prefix}${i + 1}`,
		kind,
		name: String(item?.name ?? `${prefix}${i + 1}`),
		status: (item?.status?.state ?? item?.state) === 'RUNNING' ? 'running' : 'stopped',
		cores: null,
		mem: null,
		cpu: null,
		memPct: null,
		netTotal: 0
	});
	return {
		href,
		guests: [
			...(data?.vms ?? []).map(guest('VM', 'vm')),
			...(data?.apps ?? []).map(guest('App', 'app'))
		]
	};
}

/**
 * @typedef {{
 *   call: (method: string, params?: unknown[]) => Promise<any>,
 *   realtime: () => Promise<any>
 * }} TrueNASLink La connexion tenue par `truenas-rpc.server.js` (ou une fausse, dans les tests).
 */

/**
 * @param {{ url: string, href?: string }} config
 * @param {TrueNASLink} link
 */
export function createTrueNAS(config, link) {
	const history = keptHistory(`truenas-disks:${config.url}`);
	/** @type {{ at: number, value: Promise<TrueNASData> } | undefined} */
	let hit;
	/** Une lecture pour les trois cartes ; les listes sans mesure du moment se gardent 30 s. */
	/** @type {{ at: number, value: Promise<any[]> } | undefined} */
	let slow;
	const lists = () => {
		if (slow && Date.now() - slow.at < 30000) return slow.value;
		const value = Promise.all([
			link.call('system.info'),
			link.call('pool.query'),
			link.call('disk.temperatures', [[]]).catch(() => null),
			link.call('app.query').catch(() => []),
			link.call('vm.query').catch(() => [])
		]);
		slow = { at: Date.now(), value };
		value.catch(() => (slow = undefined));
		return value;
	};
	/** @returns {Promise<TrueNASData>} */
	const load = () => {
		if (hit && Date.now() - hit.at < 2000) return hit.value;
		const value = Promise.all([lists(), link.realtime()]).then(
			([[info, pools, temps, apps, vms], realtime]) => ({ info, realtime, pools, temps, apps, vms })
		);
		hit = { at: Date.now(), value };
		value.catch(() => (hit = undefined));
		return value;
	};

	return {
		/** Le relevé de fond de la carte Ressources : CPU et RAM, de l'évènement du moment, et les cœurs des crêtes. */
		async sample() {
			const realtime = await link.realtime();
			return {
				cpu: number(realtime?.cpu?.cpu?.usage),
				ram: truenasMemory(realtime?.memory)?.pct ?? null,
				cores: truenasCores(realtime?.cpu ?? {})
			};
		},
		async about() {
			const node = mapTrueNASNode(await load());
			return { name: node.name, note: node.spec };
		},
		async node() {
			const data = await load();
			const disks = diskTemperatures(data.temps);
			const series = history.record(Date.now(), {
				cpu: number(data.realtime?.cpu?.cpu?.temp),
				...Object.fromEntries(disks.map((disk) => [`disk:${disk.name}`, disk.temp]))
			});
			return mapTrueNASNode(data, {
				cpu: series.cpu,
				disks: Object.fromEntries(disks.map((disk) => [disk.name, series[`disk:${disk.name}`]]))
			});
		},
		async storage() {
			return mapTrueNASStorage(await load());
		},
		async guests() {
			return mapTrueNASGuests(await load(), openAddress(config));
		}
	};
}
