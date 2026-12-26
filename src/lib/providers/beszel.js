/**
 * Beszel : une machine que surveille son hub (PocketBase, collection `systems`), pour la carte Hyperviseur.
 * Ses résumés (`info`) : `h` nom, `k` noyau, `c` cœurs, `t` fils, `m` processeur, `u` disponibilité (s),
 * `cpu`, `mp` (mémoire) et `dp` (disque) en %, `bb` débit réseau (octets/s, `b` en Mo/s avant la 0.21), `dt`
 * température, `la` charge.
 * Pas la mémoire en octets ni le détail par cœur : la carte montre des pourcentages.
 */
import { formatRate, formatUptime } from '#lib/format.js';
import { t } from '#lib/i18n/t.js';
import { splitLogin } from './json.js';

const HOT_CELSIUS = 80;
const WARN_PERCENT = 90;

/** @param {unknown} value */
const num = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null);

/**
 * @param {any} records réponse de `/api/collections/systems/records`
 * @param {string} [wanted] Le nom de la machine dans Beszel ; absent : la première.
 */
export function mapBeszel(records, wanted) {
	/** @type {any[]} */
	const items = Array.isArray(records?.items) ? records.items : [];
	const system = wanted
		? items.find((item) => String(item?.name).toLowerCase() === wanted.toLowerCase())
		: items[0];
	if (!system) {
		throw new Error(
			wanted
				? t('Beszel ne connaît pas la machine {wanted}', { wanted })
				: t('Beszel : aucune machine')
		);
	}
	if (system.status !== 'up')
		throw new Error(
			t('{name} : {message}', {
				name: 'Beszel',
				message: `${system.name} ${system.status ?? t('injoignable')}`
			})
		);
	const info = system.info ?? {};
	const rate = num(info.bb) ?? (num(info.b) === null ? null : info.b * 1e6);
	const disk = num(info.dp);
	const temp = num(info.dt);
	const load = Array.isArray(info.la) ? num(info.la[0]) : num(info.l1);
	const threads = num(info.t) ?? num(info.c);
	return {
		name: String(system.name ?? info.h ?? 'beszel').toUpperCase(),
		spec: [info.m, threads ? `${threads}t` : null, info.k ? t('noyau {k}', { k: info.k }) : null]
			.filter(Boolean)
			.join(' · '),
		uptime: num(info.u) === null ? '—' : formatUptime(info.u),
		cpu: Math.round(num(info.cpu) ?? 0),
		ram: Math.round(num(info.mp) ?? 0),
		// Pas d'octets chez Beszel : le pourcentage de l'anneau suffit.
		ramDetail: null,
		cores: null,
		ramParts: null,
		metrics: [
			...(temp === null
				? []
				: [
						{
							label: 'temp',
							value: `${Math.round(temp)} °C`,
							pct: temp,
							color: 'var(--acc)',
							warn: temp >= HOT_CELSIUS
						}
					]),
			...(disk === null
				? []
				: [
						{
							label: t('disque'),
							value: `${disk.toFixed(1)} %`,
							pct: disk,
							color: 'var(--color-violet)',
							warn: disk >= WARN_PERCENT
						}
					])
		],
		// Beszel additionne reçu et envoyé.
		net: rate === null ? '' : t('réseau {rate}', { rate: formatRate(rate) }),
		pressure: load === null ? '' : `load ${load.toFixed(2)}`
	};
}

/**
 * @param {{ url: string, login: string, system?: string, insecure?: boolean }} config
 * @param {ReturnType<typeof import('./json.js').jsonClient>} json
 */
export function createBeszel(config, json) {
	const base = config.url.replace(/\/+$/, '');
	const options = { label: 'Beszel', insecure: config.insecure };
	return async () => {
		const { user, password } = splitLogin(config.login);
		// Un jeton par lecture : le hub le donne vite, et la session ne vaut pas d'être gardée.
		const { token } = await json(`${base}/api/collections/users/auth-with-password`, {
			...options,
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ identity: user, password })
		});
		const records = await json(`${base}/api/collections/systems/records?perPage=500`, {
			...options,
			headers: { Authorization: token }
		});
		return mapBeszel(records, config.system);
	};
}
