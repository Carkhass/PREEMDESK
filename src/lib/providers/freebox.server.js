import { t } from '#lib/i18n/t.js';
import { createHmac, randomBytes } from 'node:crypto';
import { request } from './http.server.js';
import { unreachable } from './json.js';
import { boxPorts, mapRouter, pushRates } from './freebox.js';

/**
 * Freebox OS côté serveur : la session d'une app appairée, le relevé de la carte BOX, et l'appairage
 * lancé depuis les réglages. Le jeton de l'app ne quitte jamais le serveur : l'appairage le garde en
 * mémoire et ne donne au navigateur qu'une référence à usage unique (`pairing:<id>`), remplacée par le
 * jeton au moment d'enregistrer la source.
 */

export const APP_ID = 'fr.preemdesk';
const APP = { app_id: APP_ID, app_name: 'Preemdesk', app_version: '1', device_name: 'Preemdesk' };

/** Les refus de Freebox OS, en clair. */
const REFUSALS = /** @type {Record<string, string>} */ ({
	invalid_token: 'jeton refusé : l’app a été retirée de la box, refais l’appairage',
	pending_token: 'appairage pas encore confirmé sur l’écran de la box',
	insufficient_rights: 'droits insuffisants pour cette app',
	denied_from_external_ip: 'la box refuse : appairage possible depuis le réseau local seulement',
	new_apps_denied: 'la box refuse les nouvelles apps (Paramètres › Gestion des accès)',
	apps_denied: 'la box refuse les apps (Paramètres › Gestion des accès)',
	ratelimited: 'trop d’essais : la box demande d’attendre'
});

/**
 * Un appel à l'API : le résultat, ou une erreur qui dit le refus sans rien citer de la requête.
 * @param {string} url
 * @param {{ method?: string, body?: unknown, session?: string, timeoutMs?: number }} [options]
 */
async function call(url, { method = 'GET', body, session, timeoutMs } = {}) {
	/** @type {Record<string, string>} */
	const headers = { 'Content-Type': 'application/json' };
	if (session) headers['X-Fbx-App-Auth'] = session;
	const reply = await request(url, {
		method,
		headers,
		body: body === undefined ? undefined : JSON.stringify(body),
		timeoutMs
	}).catch((error) => {
		throw Object.assign(new Error(unreachable('Freebox', error)), { code: error?.code });
	});
	/** @type {any} */
	let data;
	try {
		data = JSON.parse(reply.body);
	} catch {
		throw new Error(t('Freebox a répondu HTTP {status}', { status: reply.status }));
	}
	if (!data?.success) {
		const code = String(data?.error_code ?? `HTTP ${reply.status}`);
		throw Object.assign(
			new Error(REFUSALS[code] ? t(REFUSALS[code]) : t('Freebox refuse ({code})', { code })),
			{ code }
		);
	}
	return data.result;
}

/**
 * L'adresse de l'API de cette box, version comprise : `/api_version` la donne (`/api/` et « 12.1 »).
 * @param {string} url
 * @param {number} [timeoutMs]
 */
export async function apiBase(url, timeoutMs) {
	const root = url.replace(/\/+$/, '');
	const reply = await request(`${root}/api_version`, { timeoutMs }).catch((error) => {
		throw Object.assign(new Error(unreachable('Freebox', error)), { code: error?.code });
	});
	/** @type {any} */
	let info;
	try {
		info = JSON.parse(reply.body);
	} catch {
		info = null;
	}
	const major = Number.parseInt(String(info?.api_version ?? ''), 10);
	if (!Number.isInteger(major))
		throw new Error(t('ce n’est pas une Freebox (pas de /api_version)'));
	const base = String(info.api_base_url ?? '/api/')
		.replace(/^\/?/, '/')
		.replace(/\/?$/, '/');
	return {
		base: `${root}${base}v${major}`,
		model: String(info.box_model_name ?? info.device_name ?? '')
	};
}

/**
 * Le mot de passe d'une session : HMAC-SHA1 du défi, avec le jeton de l'app pour clé, en hexadécimal.
 * @param {string} appToken
 * @param {string} challenge
 */
export const sessionPassword = (appToken, challenge) =>
	createHmac('sha1', appToken).update(challenge).digest('hex');

/**
 * Ouvre une session.
 * @param {string} base
 * @param {string} appToken
 * @param {number} [timeoutMs]
 */
async function openSession(base, appToken, timeoutMs) {
	const { challenge } = await call(`${base}/login/`, { timeoutMs });
	const result = await call(`${base}/login/session/`, {
		method: 'POST',
		body: {
			app_id: APP_ID,
			app_version: APP.app_version,
			password: sessionPassword(appToken, challenge)
		},
		timeoutMs
	});
	return String(result.session_token);
}

/**
 * Un client de box : la session s'ouvre au premier appel et se rouvre une fois quand la box la dit
 * expirée (`auth_required`).
 * @param {{ url: string, key: string }} config
 * @param {number} [timeoutMs]
 */
export function freeboxClient(config, timeoutMs) {
	/** @type {{ base: string, model: string } | null} */
	let api = null;
	/** @type {string | null} */
	let session = null;
	/** @param {string} path */
	async function get(path) {
		api ??= await apiBase(config.url, timeoutMs);
		const { base } = api;
		session ??= await openSession(base, config.key, timeoutMs);
		try {
			return await call(`${base}${path}`, { session, timeoutMs });
		} catch (error) {
			if (/** @type {any} */ (error)?.code !== 'auth_required') throw error;
			session = await openSession(base, config.key, timeoutMs);
			return call(`${base}${path}`, { session, timeoutMs });
		}
	}
	return {
		get,
		model: () => api?.model ?? ''
	};
}

/**
 * Le relevé de la carte BOX. La ligne est indispensable ; le reste (appareils, box, Wi-Fi) manque
 * sans faire tomber la carte. Les courbes du débit se tiennent ici, d'un relevé à l'autre.
 * @param {{ url: string, key: string }} config
 * @param {ReturnType<typeof freeboxClient>} [client] Celui de la box, partagé avec `createFreeboxPorts`.
 */
export function createFreebox(config, client = freeboxClient(config)) {
	let history = {
		down: /** @type {(number | null)[]} */ ([]),
		up: /** @type {(number | null)[]} */ ([])
	};
	/** @param {string} path */
	const maybe = (path) => client.get(path).catch(() => null);
	return async () => {
		const connection = await client.get('/connection/');
		const [hosts, system, config, aps] = await Promise.all([
			maybe('/lan/browser/pub/'),
			maybe('/system/'),
			maybe('/wifi/config/'),
			maybe('/wifi/ap/')
		]);
		const router = mapRouter({
			connection,
			hosts,
			system,
			wifi: config ? { config, aps: Array.isArray(aps) ? aps : [] } : null
		});
		history = pushRates(history, router.down, router.up);
		if (router.box && !router.box.model) router.box.model = client.model();
		return { ...router, history };
	};
}

/**
 * Les ports de la box et leur débit, pour la scène du réseau : un appel pour l'état des ports, un par port branché
 * pour son débit (un débit qui ne répond pas manque, sans faire tomber les autres).
 * @param {ReturnType<typeof freeboxClient>} client
 */
export function createFreeboxPorts(client) {
	return async () => {
		const status = await client.get('/switch/status/');
		const linked = (Array.isArray(status) ? status : []).filter((port) => port?.link === 'up');
		const stats = await Promise.all(
			linked.map((port) => client.get(`/switch/port/${Number(port.id)}/stats/`).catch(() => null))
		);
		return boxPorts(
			status,
			Object.fromEntries(linked.map((port, i) => [String(port.id), stats[i]]))
		);
	};
}

/** Un appairage dure le temps de confirmer sur la box ; au-delà, la référence ne vaut plus rien. */
const PAIRING_MS = 10 * 60_000;
/** @type {Map<string, { url: string, base: string, track: number, token: string, at: number, granted: boolean }>} */
const pairings = new Map();

/** @param {number} now */
function forgetOld(now) {
	for (const [id, pairing] of pairings) if (now - pairing.at > PAIRING_MS) pairings.delete(id);
}

/**
 * Demande à la box d'accepter Preemdesk : l'écran de la Freebox affiche la demande, à valider d'un ✓.
 * @param {string} url
 * @returns {Promise<{ id: string }>}
 */
export async function startPairing(url, now = Date.now()) {
	forgetOld(now);
	const { base } = await apiBase(url, 5000);
	const result = await call(`${base}/login/authorize/`, {
		method: 'POST',
		body: APP,
		timeoutMs: 5000
	});
	const id = randomBytes(16).toString('hex');
	pairings.set(id, {
		url: url.replace(/\/+$/, ''),
		base,
		track: Number(result.track_id),
		token: String(result.app_token),
		at: now,
		granted: false
	});
	return { id };
}

/**
 * Où en est l'appairage : `pending` tant que la box attend, puis `granted`, `denied` ou `timeout`.
 * @param {string} id
 * @returns {Promise<{ status: string }>}
 */
export async function pairingStatus(id) {
	const pairing = pairings.get(id);
	if (!pairing) return { status: 'unknown' };
	if (pairing.granted) return { status: 'granted' };
	const result = await call(`${pairing.base}/login/authorize/${pairing.track}`, {
		timeoutMs: 5000
	});
	const status = String(result?.status ?? 'unknown');
	if (status === 'granted') pairing.granted = true;
	else if (status !== 'pending') pairings.delete(id);
	return { status };
}

const REFERENCE = /^pairing:([a-f0-9]{32})$/;

/**
 * Remplace la référence d'un appairage accepté par le jeton qu'il a reçu, pour la même adresse
 * seulement. Toute autre valeur passe telle quelle ; une référence inconnue ou périmée devient vide.
 * @param {unknown} value
 * @param {unknown} url
 */
export function redeemPairing(value, url) {
	const match = typeof value === 'string' ? REFERENCE.exec(value) : null;
	if (!match) return value;
	const pairing = pairings.get(match[1]);
	const same = typeof url === 'string' && pairing?.url === url.replace(/\/+$/, '');
	return pairing?.granted && same ? pairing.token : '';
}
