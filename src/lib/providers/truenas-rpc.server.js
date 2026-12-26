import { t } from '#lib/i18n/t.js';
import { WebSocket } from 'ws';

/**
 * La connexion à TrueNAS : JSON-RPC 2.0 sur WebSocket (`wss://hôte/api/current`), ouverte au premier besoin,
 * connectée par la clé d'API (`auth.login_with_api_key`), abonnée à `reporting.realtime`, et gardée ouverte
 * tant qu'on s'en sert : une connexion par machine, pas une par lecture. Fermée après `IDLE_MS` sans usage,
 * rouverte à la demande. En https seulement : TrueNAS révoque une clé envoyée en clair.
 */

const CALL_MS = 8000;
const IDLE_MS = 3 * 60_000;
/** Une mesure du moment plus vieille ne compte plus : l'abonnement s'est tu. */
const REALTIME_MS = 15_000;

/**
 * @typedef {{
 *   socket: WebSocket,
 *   ready: Promise<void>,
 *   pending: Map<number, { resolve: (value: any) => void, reject: (error: Error) => void }>,
 *   next: number,
 *   latest?: { at: number, fields: any },
 *   waiters: ((fields: any) => void)[],
 *   used: number,
 *   timer?: ReturnType<typeof setInterval>
 * }} Link
 */

const holder = /** @type {any} */ (globalThis);
/** @returns {Map<string, Link>} Gardées d'une révision de la config à l'autre (et des rechargements du dev). */
const links = () => (holder.__preemdeskTrueNAS ??= new Map());

/** @param {string} url */
export const socketUrl = (url) => `${url.replace(/\/+$/, '').replace(/^http/i, 'ws')}/api/current`;

/**
 * @param {{ url: string, key: string, insecure?: boolean }} config
 * @returns {Link}
 */
function open(config) {
	const socket = new WebSocket(socketUrl(config.url), {
		rejectUnauthorized: config.insecure !== true,
		handshakeTimeout: CALL_MS
	});
	/** @type {Link} */
	const link = /** @type {any} */ ({
		socket,
		pending: new Map(),
		next: 1,
		waiters: [],
		used: Date.now()
	});
	/** @param {string} method @param {unknown[]} params */
	const send = (method, params) =>
		new Promise((resolve, reject) => {
			const id = link.next++;
			const timer = setTimeout(() => {
				link.pending.delete(id);
				reject(new Error(t('TrueNAS : délai dépassé ({method})', { method })));
			}, CALL_MS);
			link.pending.set(id, {
				resolve: (value) => (clearTimeout(timer), resolve(value)),
				reject: (error) => (clearTimeout(timer), reject(error))
			});
			socket.send(JSON.stringify({ jsonrpc: '2.0', id, method, params }));
		});
	/** @type {any} */ (link).send = send;
	link.ready = new Promise((resolve, reject) => {
		socket.once('open', async () => {
			try {
				if ((await send('auth.login_with_api_key', [config.key])) !== true) {
					throw new Error(t('TrueNAS : clé refusée'));
				}
				await send('core.subscribe', ['reporting.realtime']);
				resolve();
			} catch (error) {
				reject(error);
				socket.terminate();
			}
		});
		socket.once('error', (/** @type {any} */ error) =>
			reject(
				new Error(
					error.code
						? t('TrueNAS injoignable ({code})', { code: error.code })
						: t('{name} : {message}', { name: 'TrueNAS', message: error.message }) // « Unexpected server response: 404 » : pas d'API ici
				)
			)
		);
	});
	link.ready.catch(() => {});
	socket.on('message', (raw) => {
		let message;
		try {
			message = JSON.parse(String(raw));
		} catch {
			return;
		}
		if (message.id && link.pending.has(message.id)) {
			const waiting = link.pending.get(message.id);
			link.pending.delete(message.id);
			if (message.error) {
				// Le message de TrueNAS seul, jamais la requête : elle peut porter la clé.
				waiting?.reject(
					new Error(
						t('{name} : {message}', {
							name: 'TrueNAS',
							message: message.error.data?.reason ?? message.error.message ?? t('refus')
						})
					)
				);
			} else waiting?.resolve(message.result);
			return;
		}
		// Un évènement (`collection_update`) : la mesure du moment, environ toutes les 2 s.
		const fields = message.params?.fields;
		if (message.params?.collection === 'reporting.realtime' && fields) {
			link.latest = { at: Date.now(), fields };
			for (const wake of link.waiters.splice(0)) wake(fields);
		}
	});
	socket.on('close', () => {
		clearInterval(link.timer);
		for (const waiting of link.pending.values())
			waiting.reject(new Error(t('TrueNAS : connexion fermée')));
		link.pending.clear();
		if (links().get(keyOf(config)) === link) links().delete(keyOf(config));
	});
	socket.on('error', () => {});
	link.timer = setInterval(() => {
		if (Date.now() - link.used > IDLE_MS) socket.close();
	}, 30_000);
	link.timer.unref?.();
	return link;
}

/** @param {{ url: string, key: string }} config */
const keyOf = (config) => `${config.url}|${config.key}`;

/** @param {{ url: string, key: string, insecure?: boolean }} config */
async function linkOf(config) {
	let link = links().get(keyOf(config));
	if (!link || link.socket.readyState > WebSocket.OPEN) {
		link = open(config);
		links().set(keyOf(config), link);
	}
	link.used = Date.now();
	try {
		await link.ready;
	} catch (error) {
		links().delete(keyOf(config));
		throw error;
	}
	return link;
}

/**
 * La connexion d'une source TrueNAS, dans la forme qu'attend `createTrueNAS`.
 * @param {{ url: string, key: string, insecure?: boolean }} config
 * @returns {import('./truenas.js').TrueNASLink}
 */
export function truenasLink(config) {
	return {
		async call(method, params = []) {
			const link = await linkOf(config);
			return /** @type {any} */ (link).send(method, params);
		},
		async realtime() {
			const link = await linkOf(config);
			if (link.latest && Date.now() - link.latest.at < REALTIME_MS) return link.latest.fields;
			return new Promise((resolve, reject) => {
				const timer = setTimeout(
					() => reject(new Error(t('TrueNAS : aucune mesure reçue'))),
					CALL_MS
				);
				link.waiters.push((fields) => (clearTimeout(timer), resolve(fields)));
			});
		}
	};
}
