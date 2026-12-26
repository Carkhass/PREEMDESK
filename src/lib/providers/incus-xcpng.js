import { formatBytes, formatShare, formatUptime, ratio } from '#lib/format.js';
import { t } from '#lib/i18n/t.js';

/**
 * Normalise Incus / LXD (`/1.0`, `/1.0/resources`, `/1.0/instances?recursion=1`, `/1.0/storage-pools?recursion=1`)
 * et XCP-ng / Xen Orchestra (`/rest/v0/hosts`, `/rest/v0/vms`, `/rest/v0/srs`) vers les formes communes des cartes
 * `node`, `guests` et `storage`.
 */

const WARN_PERCENT = 85;
const HOT_CELSIUS = 80;

/** @param {unknown} v */
const num = (v) =>
	typeof v === 'number' && Number.isFinite(v)
		? v
		: Number.isFinite(Number(v)) && v !== '' && v !== null
			? Number(v)
			: null;

/**
 * Incus / LXD → `{ node, guests, storage }`.
 * @param {{
 *   info?: any,
 *   resources?: any,
 *   instances?: any[],
 *   pools?: any[],
 *   poolStates?: Record<string, any>
 * }} raw
 * @param {string} sourceName
 * @param {{ href?: string | null }} [opts]
 */
export function mapIncus(raw, sourceName, { href = null } = {}) {
	const info = raw?.info?.metadata ?? raw?.info ?? {};
	const env = info.environment ?? {};
	const res = raw?.resources?.metadata ?? raw?.resources ?? {};
	const mem = res.memory ?? {};
	const totalMem = num(mem.total) ?? 0;
	const usedMem = num(mem.used) ?? 0;
	const ramPct = totalMem > 0 ? ratio(usedMem, totalMem) : 0;

	const sockets = Array.isArray(res.cpu?.sockets) ? res.cpu.sockets : [];
	const coresCount =
		Number(
			res.cpu?.total ??
				sockets.reduce(
					(/** @type {number} */ s, /** @type {any} */ sk) => s + (Number(sk?.cores?.length) || 0),
					0
				)
		) || null;
	const load = num(res.load?.average_1min);
	const cpuPct =
		load !== null && coresCount ? Math.min(100, Math.round((load / coresCount) * 100)) : 0;

	const hostName = String(env.server_name || env.hostname || sourceName).toUpperCase();
	const version = env.server_version
		? `${env.server ?? 'Incus'} ${env.server_version}`
		: 'Incus / LXD';

	const instList = Array.isArray(raw?.instances) ? raw.instances : [];
	const guests = instList.map((inst, i) => {
		const st = String(inst?.status ?? '').toLowerCase();
		const running = st === 'running';
		const paused = st === 'frozen' || st === 'stopped' ? false : false;
		const type = inst?.type === 'virtual-machine' ? 'vm' : 'ct';
		const memUsage = num(inst?.state?.memory?.usage) ?? null;
		const limitsMem = num(inst?.expanded_config?.['limits.memory']) ?? null;
		const addr = Object.values(inst?.state?.network ?? {})
			.flatMap((iface) => (Array.isArray(iface?.addresses) ? iface.addresses : []))
			.find((a) => a?.family === 'inet' && a?.scope === 'global')?.address;
		return {
			id: String(inst?.name || `incus-${i}`),
			kind: /** @type {'vm' | 'ct'} */ (type),
			name: String(inst?.name || `instance-${i}`),
			status: running ? 'running' : st === 'frozen' ? 'paused' : 'stopped',
			cpu: 0,
			ram: memUsage !== null && limitsMem ? ratio(memUsage, limitsMem) : 0,
			ramUsed: memUsage,
			ip: addr ? String(addr) : null,
			uptime:
				running && inst?.created_at
					? formatUptime(Math.max(0, (Date.now() - Date.parse(inst.created_at)) / 1000))
					: null,
			href: paused ? null : href
		};
	});

	const poolList = Array.isArray(raw?.pools) ? raw.pools : [];
	const volumes = poolList.map((pool, i) => {
		const pName = String(pool?.name || `pool-${i}`);
		const state = raw?.poolStates?.[pName]?.space ?? {};
		const total = num(state.total) ?? 0;
		const used = num(state.used) ?? 0;
		const pct = total > 0 ? ratio(used, total) : 0;
		const alert = pct >= WARN_PERCENT || (pool?.status && pool.status !== 'Created');
		return {
			name: pName,
			value: total
				? `${formatBytes(used)} / ${formatBytes(total)}`
				: String(pool?.driver ?? 'pool'),
			pct,
			alert,
			color: alert ? 'var(--color-warn)' : i % 2 ? 'var(--sec)' : 'var(--acc)'
		};
	});

	const node = {
		name: hostName,
		spec: [
			version,
			env.kernel_version ? `Linux ${env.kernel_version}` : null,
			formatBytes(totalMem)
		]
			.filter(Boolean)
			.join(' · '),
		uptime: null,
		cpu: cpuPct,
		ram: Math.round(ramPct),
		ramDetail: totalMem ? formatShare(usedMem, totalMem) : null,
		cores: null,
		metrics: [
			...(load !== null
				? [
						{
							label: 'load 1m',
							value: load.toFixed(2),
							pct: Math.min(100, cpuPct),
							color: 'var(--acc)'
						}
					]
				: [])
		],
		disks: [],
		net: '',
		pressure: `${guests.filter((g) => g.status === 'running').length}/${guests.length} ${t('en marche')}`,
		href
	};

	return {
		node,
		guests: {
			total: guests.length,
			running: guests.filter((g) => g.status === 'running').length,
			guests,
			href
		},
		storage: { volumes, disks: [], note: volumes.length ? `${volumes.length} pool(s)` : '' }
	};
}

/**
 * XCP-ng via Xen Orchestra REST (`/rest/v0/hosts`, `/rest/v0/vms`, `/rest/v0/srs`).
 * @param {{ hosts?: any[], vms?: any[], srs?: any[] }} raw
 * @param {string} sourceName
 * @param {{ href?: string | null }} [opts]
 */
export function mapXcpng(raw, sourceName, { href = null } = {}) {
	const hosts = Array.isArray(raw?.hosts) ? raw.hosts : [];
	const mainHost = hosts[0] ?? {};
	const totalMem = num(mainHost?.memory?.size) ?? 0;
	const usageMem = num(mainHost?.memory?.usage) ?? 0;
	const ramPct = totalMem > 0 ? ratio(usageMem, totalMem) : 0;
	const cpuCount = Number(mainHost?.cpus?.cores ?? mainHost?.cpus?.sockets ?? 0) || null;
	const cpuRaw = num(mainHost?.$metrics?.cpuUsage ?? mainHost?.cpuUsage);
	const cpuPct = cpuRaw !== null ? Math.round(cpuRaw <= 1 ? cpuRaw * 100 : cpuRaw) : 0;

	const vmList = (Array.isArray(raw?.vms) ? raw.vms : []).filter(
		(vm) =>
			vm &&
			!vm.is_a_template &&
			vm.name_label &&
			!String(vm.name_label).startsWith('Control domain')
	);
	const guests = vmList.map((vm, i) => {
		const pState = String(vm.power_state ?? '').toLowerCase();
		const status = pState === 'running' ? 'running' : pState === 'paused' ? 'paused' : 'stopped';
		const addr = Object.values(vm.addresses ?? {}).find(
			(v) => typeof v === 'string' && /^\d+\./.test(v)
		);
		return {
			id: String(vm.uuid || vm.id || `xo-${i}`),
			kind: /** @type {'vm'} */ ('vm'),
			name: String(vm.name_label),
			status,
			cpu: 0,
			ram: 0,
			ramUsed: num(vm.memory?.dynamic?.[0]) ?? null,
			ip: addr ? String(addr) : null,
			uptime: null,
			href
		};
	});

	const srs = (Array.isArray(raw?.srs) ? raw.srs : []).filter(
		(sr) => sr && num(sr.size) && Number(sr.size) > 0 && sr.type !== 'iso'
	);
	const volumes = srs.map((sr, i) => {
		const total = num(sr.size) ?? 0;
		const used = num(sr.physical_usage ?? sr.usage) ?? 0;
		const pct = ratio(used, total);
		const alert = pct >= WARN_PERCENT;
		return {
			name: String(sr.name_label || `SR-${i + 1}`),
			value: `${formatBytes(used)} / ${formatBytes(total)}`,
			pct,
			alert,
			color: alert ? 'var(--color-warn)' : i % 2 ? 'var(--sec)' : 'var(--acc)'
		};
	});

	const cpuTemp = num(mainHost?.$metrics?.temp);
	const node = {
		name: String(mainHost.name_label || sourceName).toUpperCase(),
		spec: [
			'XCP-ng',
			mainHost.version,
			cpuCount ? t({ one: '{n} cœur', other: '{n} cœurs' }, { n: cpuCount }) : null,
			formatBytes(totalMem)
		]
			.filter(Boolean)
			.join(' · '),
		uptime: num(mainHost.startTime)
			? formatUptime(Math.max(0, Date.now() / 1000 - Number(mainHost.startTime)))
			: null,
		cpu: cpuPct,
		ram: Math.round(ramPct),
		ramDetail: totalMem ? formatShare(usageMem, totalMem) : null,
		cores: null,
		metrics: [
			...(cpuTemp !== null
				? [
						{
							label: 'cpu temp',
							value: `${Math.round(cpuTemp)} °C`,
							pct: cpuTemp,
							color: 'var(--acc)',
							warn: cpuTemp >= HOT_CELSIUS
						}
					]
				: [])
		],
		disks: [],
		net: '',
		pressure: `${t({ one: '{n} hôte', other: '{n} hôtes' }, { n: hosts.length })} · ${guests.filter((g) => g.status === 'running').length}/${guests.length} VM`,
		href
	};

	return {
		node,
		guests: {
			total: guests.length,
			running: guests.filter((g) => g.status === 'running').length,
			guests,
			href
		},
		storage: {
			volumes,
			disks: [],
			note: hosts.length > 1 ? t({ one: '{n} hôte', other: '{n} hôtes' }, { n: hosts.length }) : ''
		}
	};
}
