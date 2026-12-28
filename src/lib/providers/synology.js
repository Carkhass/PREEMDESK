import { formatBytes, formatRate, formatShare, formatUptime, ratio } from '#lib/format.js';
import { openAddress } from '#lib/config/open-address.js';
import { t } from '#lib/i18n/t.js';
import { splitLogin } from './json.js';
import { keptHistory } from './sensors.js';

/**
 * Synology DSM 7, par son API web (`/webapi/entry.cgi`, en POST : rien dans l'adresse). DSM n'a pas de clé
 * d'API : un compte et son mot de passe ouvrent une session (`SYNO.API.Auth`, `format=sid`), gardée et
 * rouverte quand elle expire. Mesures : `SYNO.Core.System.Utilization` ; machine : `SYNO.DSM.Info` ;
 * volumes et disques : `SYNO.Storage.CGI.Storage` ; invités : Container Manager et Virtual Machine Manager,
 * s'ils sont installés.
 *
 * Non vérifié sur une vraie machine : noms de champs tirés de la documentation de l'API et de projets
 * qui la lisent.
 */

const WARN_PERCENT = 85;
const DISK_WARN_C = 50;
const KIB = 1024;
const DISK_COLORS = ['var(--color-violet)', 'var(--color-pink)', 'var(--sec)', 'var(--acc)'];
/** Codes de DSM : session expirée, coupée ou inconnue (la rouvrir) ; double authentification exigée. */
const SESSION_CODES = [106, 107, 119];
const TWO_FACTOR_CODES = [403, 404, 406];

/** @param {unknown} value */
const number = (value) => {
	const parsed = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
	return typeof parsed === 'number' && Number.isFinite(parsed) ? parsed : null;
};

/**
 * @typedef {{ info?: any, use?: any, storage?: any, containers?: any[], vms?: any[] }} SynologyData
 */

/** Le CPU : DSM le donne par part (utilisateur, système, autre). @param {any} cpu */
const cpuLoad = (cpu) =>
	(number(cpu?.user_load) ?? 0) + (number(cpu?.system_load) ?? 0) + (number(cpu?.other_load) ?? 0);

/** La RAM, en kilo-octets chez DSM. @param {any} memory */
function synologyMemory(memory) {
	const total = number(memory?.total_real);
	const free = number(memory?.avail_real);
	if (!total || free === null) return null;
	const cache = (number(memory.cached) ?? 0) + (number(memory.buffer) ?? 0);
	const pct = number(memory.real_usage) ?? ratio(total - free - cache, total);
	return {
		total: total * KIB,
		free: free * KIB,
		cache: cache * KIB,
		used: Math.max(0, total - free - cache) * KIB,
		pct
	};
}

/** Un état de DSM qui va bien. @param {unknown} status */
const fine = (status) => !status || ['normal', 'background'].includes(String(status).toLowerCase());

/**
 * La carte Hyperviseur.
 * @param {SynologyData} data
 * @param {{ temp?: (number | null)[], disks?: Record<string, (number | null)[]> }} [history]
 */
export function mapSynologyNode(data, history) {
	const { info = {}, use = {}, storage = {} } = data ?? {};
	const memory = synologyMemory(use.memory);
	const temp = number(info.temperature);
	const link =
		(use.network ?? []).find((/** @type {any} */ item) => item?.device === 'total') ??
		use.network?.[0] ??
		{};
	const volumes = storage.volumes ?? [];
	const bad = volumes.filter((/** @type {any} */ volume) => !fine(volume.status)).length;
	const ram = number(info.ram);
	return {
		name: String(info.hostname ?? info.model ?? 'synology').toUpperCase(),
		spec: [
			info.model && info.hostname ? info.model : null,
			info.version_string ? String(info.version_string).replace(/^DSM\s*/, 'DSM ') : 'DSM',
			formatBytes(ram ? ram * KIB * KIB : memory?.total)
		]
			.filter(Boolean)
			.join(' · '),
		uptime: formatUptime(number(info.uptime)),
		cpu: Math.round(cpuLoad(use.cpu)),
		ram: Math.round(memory?.pct ?? 0),
		ramDetail: memory ? formatShare(memory.used, memory.total) : null,
		cores: null,
		ramParts: memory && [
			{ name: t('système'), bytes: memory.used, kind: 'host' },
			{ name: 'cache', bytes: memory.cache, kind: 'cache' },
			{ name: t('libre'), bytes: memory.free, kind: 'free' }
		],
		// La sonde de la carte mère, pas celle du processeur : elle a son propre seuil, celui de DSM.
		metrics:
			temp === null
				? []
				: [
						{
							label: 'temp',
							value: `${Math.round(temp)} °C`,
							pct: temp,
							color: 'var(--acc)',
							warn: info.temperature_warn === true,
							temp: true,
							history: history?.temp
						}
					],
		disks: (storage.disks ?? []).map((/** @type {any} */ disk, /** @type {number} */ i) => {
			const value = number(disk.temp);
			const label = String(disk.name ?? disk.id ?? t('disque {n}', { n: i + 1 }));
			return {
				label,
				value: value === null ? t('au repos') : `${value} °C`,
				pct: value ?? 0,
				color: DISK_COLORS[i % DISK_COLORS.length],
				warn: value !== null && value >= DISK_WARN_C,
				temp: value,
				history: history?.disks?.[label]
			};
		}),
		net: `↓ ${formatRate(number(link.rx))} · ↑ ${formatRate(number(link.tx))}`,
		pressure: `${volumes.length} volume${volumes.length > 1 ? 's' : ''} · ${bad ? t('{n} en défaut', { n: bad }) : t('sains')}`
	};
}

/**
 * La carte Stockage : un volume par volume de DSM. Un volume dégradé ou en panne porte `problem` : alerte
 * critique.
 * @param {SynologyData} data
 */
export function mapSynologyStorage(data) {
	const list = data?.storage?.volumes ?? [];
	const volumes = list.map((/** @type {any} */ volume, /** @type {number} */ i) => {
		const used = number(volume.size?.used);
		const total = number(volume.size?.total);
		const pct = ratio(used, total);
		const problem = fine(volume.status) ? null : String(volume.status).toLowerCase();
		const share = `${formatBytes(used)} / ${formatBytes(total)}`;
		const alert = pct >= WARN_PERCENT || Boolean(problem);
		return {
			name: String(volume.display_name ?? volume.vol_path ?? volume.id ?? '?').replace(/^\//, ''),
			value: problem ? `${problem} · ${share}` : share,
			pct,
			alert,
			...(problem ? { problem } : {}),
			color: alert ? 'var(--color-warn)' : i % 2 ? 'var(--sec)' : 'var(--acc)'
		};
	});
	const disks = synologyDisks(data?.storage?.disks);
	const bad = volumes.filter((/** @type {any} */ volume) => volume.problem).length;
	return {
		note: `${t({ one: '{n} disque', other: '{n} disques' }, { n: disks.length })} · ${bad ? t({ one: '{n} volume en défaut', other: '{n} volumes en défaut' }, { n: bad }) : t('tout en ligne')}`,
		volumes,
		disks
	};
}

/**
 * Les disques de DSM : leur état (`overview_status`, sinon `smart_status`), leur température, et la vie
 * restante d'un SSD quand DSM la juge fiable (`remain_life`).
 * @param {any} list
 * @returns {import('./disks.js').Disk[]}
 */
export function synologyDisks(list) {
	return (Array.isArray(list) ? list : []).map((disk, i) => {
		const state = disk.overview_status ?? disk.smart_status ?? disk.status;
		const life = disk.remain_life?.trustable === false ? null : number(disk.remain_life?.value);
		return {
			name: String(disk.name ?? disk.id ?? t('disque {n}', { n: i + 1 })),
			model: String(disk.model ?? '').trim(),
			health: state ? (fine(state) ? 'ok' : 'failed') : null,
			...(state && !fine(state) ? { reason: String(state).toLowerCase() } : {}),
			temp: number(disk.temp),
			wear: life === null || life < 0 ? null : Math.max(0, 100 - life)
		};
	});
}

/**
 * La carte Invités : les VM puis les conteneurs, sans CPU ni RAM par invité.
 * @param {SynologyData} data
 * @param {string | null} href
 */
export function mapSynologyGuests(data, href) {
	/** @param {string} kind @param {string} prefix */
	const guest = (kind, prefix) => (/** @type {any} */ item, /** @type {number} */ i) => ({
		id: `${prefix}${i + 1}`,
		kind,
		name: String(item?.name ?? item?.guest_name ?? `${prefix}${i + 1}`),
		status:
			String(item?.status ?? item?.State ?? '').toLowerCase() === 'running' ? 'running' : 'stopped',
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
			...(data?.containers ?? []).map(guest('Docker', 'ct'))
		]
	};
}

/** Ce qu'on dit d'un refus de DSM, par son code. @param {number} code */
export function synologyError(code) {
	if (code === 400) return t('Synology : identifiants refusés');
	if (TWO_FACTOR_CODES.includes(code)) {
		return t('Synology : double authentification exigée (un compte dédié sans 2FA)');
	}
	if (code === 105) return t('Synology : ce compte n’a pas accès à cette information');
	return t('Synology : refus (code {code})', { code });
}

const holder = /** @type {any} */ (globalThis);
/** @returns {Map<string, Promise<string>>} Une session par compte, gardée d'une révision à l'autre. */
const sessions = () => (holder.__preemdeskSynology ??= new Map());

/**
 * @param {{ url: string, login: string, insecure?: boolean, href?: string }} config
 * @param {ReturnType<typeof import('./json.js').jsonClient>} json
 */
export function createSynology(config, json) {
	const base = `${config.url.replace(/\/+$/, '')}/webapi/entry.cgi`;
	const history = keptHistory(`synology-disks:${config.url}`);
	const key = `${config.url}|${config.login}`;
	/** @param {Record<string, string | number>} form */
	const post = (form) =>
		json(base, {
			method: 'POST',
			headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
			body: new URLSearchParams(
				Object.entries(form).map(([name, value]) => [name, String(value)])
			).toString(),
			insecure: config.insecure === true,
			label: 'Synology'
		});
	const login = () => {
		const { user, password } = splitLogin(config.login);
		const sid = post({
			api: 'SYNO.API.Auth',
			version: 6,
			method: 'login',
			account: user,
			passwd: password,
			session: 'Preemdesk',
			format: 'sid'
		}).then((answer) => {
			if (!answer?.success || !answer.data?.sid)
				throw new Error(synologyError(answer?.error?.code));
			return String(answer.data.sid);
		});
		sessions().set(key, sid);
		sid.catch(() => sessions().delete(key));
		return sid;
	};
	/**
	 * Un appel dans la session, rouverte une fois si DSM l'a fermée.
	 * @param {string} api @param {string} method @param {number} version @param {Record<string, string | number>} [extra]
	 */
	const call = async (api, method, version, extra = {}, retried = false) => {
		const sid = await (sessions().get(key) ?? login());
		const answer = await post({ api, method, version, ...extra, _sid: sid });
		if (answer?.success) return answer.data;
		const code = Number(answer?.error?.code);
		if (!retried && SESSION_CODES.includes(code)) {
			sessions().delete(key);
			return call(api, method, version, extra, true);
		}
		throw new Error(synologyError(code));
	};
	/** @type {{ at: number, value: Promise<SynologyData> } | undefined} */
	let hit;
	/** @type {{ at: number, value: Promise<any[]> } | undefined} */
	let slow;
	// Ce qui change peu (machine, volumes, invités) se relit toutes les 30 s ; les mesures à chaque fois.
	const lists = () => {
		if (slow && Date.now() - slow.at < 30000) return slow.value;
		const value = Promise.all([
			call('SYNO.DSM.Info', 'getinfo', 2),
			call('SYNO.Storage.CGI.Storage', 'load_info', 1).catch(() => ({})),
			call('SYNO.Docker.Container', 'list', 1, { limit: -1, offset: 0, type: 'all' })
				.then((data) => data?.containers ?? [])
				.catch(() => []),
			call('SYNO.Virtualization.API.Guest', 'list', 1)
				.then((data) => data?.guests ?? [])
				.catch(() => [])
		]);
		slow = { at: Date.now(), value };
		value.catch(() => (slow = undefined));
		return value;
	};
	/** @returns {Promise<SynologyData>} */
	const load = () => {
		if (hit && Date.now() - hit.at < 2000) return hit.value;
		const value = Promise.all([lists(), call('SYNO.Core.System.Utilization', 'get', 1)]).then(
			([[info, storage, containers, vms], use]) => ({ info, use, storage, containers, vms })
		);
		hit = { at: Date.now(), value };
		value.catch(() => (hit = undefined));
		return value;
	};

	return {
		/** Le relevé de fond de la carte Ressources : CPU et RAM. */
		async sample() {
			const use = await call('SYNO.Core.System.Utilization', 'get', 1);
			return { cpu: cpuLoad(use?.cpu), ram: synologyMemory(use?.memory)?.pct ?? null };
		},
		async about() {
			const node = mapSynologyNode(await load());
			return { name: node.name, note: node.spec };
		},
		async node() {
			const data = await load();
			const disks = mapSynologyNode(data).disks;
			const series = history.record(Date.now(), {
				temp: number(data.info?.temperature),
				...Object.fromEntries(
					disks.map((/** @type {any} */ disk) => [`disk:${disk.label}`, disk.temp])
				)
			});
			return mapSynologyNode(data, {
				temp: series.temp,
				disks: Object.fromEntries(
					disks.map((/** @type {any} */ disk) => [disk.label, series[`disk:${disk.label}`]])
				)
			});
		},
		async storage() {
			return mapSynologyStorage(await load());
		},
		async guests() {
			return mapSynologyGuests(await load(), openAddress(config));
		},
		/** Le test de connexion : la session, puis la machine. */
		async probe() {
			sessions().delete(key);
			return call('SYNO.DSM.Info', 'getinfo', 2);
		}
	};
}
