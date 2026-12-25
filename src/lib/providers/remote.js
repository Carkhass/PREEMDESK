import { t } from '#lib/i18n/t.js';
/**
 * L'accès distant : les appareils d'un réseau Tailscale (son API en ligne, `api.tailscale.com`) ou d'un
 * Headscale (le même réseau, hébergé chez soi), sous une forme commune :
 * `{ name, os, ip, online, seenMs, expiresDays }`. `seenMs` : depuis quand il ne s'est plus montré ;
 * `expiresDays` : jours avant que sa clé expire, `null` si elle n'expire pas.
 *
 * Un appareil hors ligne n'alerte pas (un téléphone dort) ; une clé qui expire, si : l'appareil sortira du
 * réseau sans prévenir, un serveur le plus souvent.
 */

export const KEY_SOON_DAYS = 7;
const DAY_MS = 86_400_000;
/** Tailscale ne dit « en ligne » qu'avec `fields=all` ; sinon, vu il y a moins de 5 min. */
const RECENT_MS = 5 * 60_000;

/**
 * @typedef {{ name: string, os: string, ip: string, online: boolean, seenMs: number | null, expiresDays: number | null }} Peer
 */

/** @param {unknown} list */
const ipv4 = (list) =>
	(Array.isArray(list) ? list : []).map(String).find((ip) => /^\d+\.\d+\.\d+\.\d+$/.test(ip)) ?? '';

/**
 * @param {string | undefined} at
 * @param {number} now
 */
const since = (at, now) => {
	const time = Date.parse(at ?? '');
	return Number.isFinite(time) && time > 0 ? Math.max(0, now - time) : null;
};

/**
 * @param {string | undefined} at
 * @param {number} now
 */
const daysLeft = (at, now) => {
	const time = Date.parse(at ?? '');
	// Headscale écrit l'an 1 pour « jamais » ; Tailscale, la date zéro.
	return Number.isFinite(time) && time > Date.UTC(2000, 0, 1)
		? Math.floor((time - now) / DAY_MS)
		: null;
};

/** @param {Peer[]} peers */
function summary(peers) {
	peers.sort(
		(a, b) =>
			Number(b.online) - Number(a.online) ||
			(a.seenMs ?? Infinity) - (b.seenMs ?? Infinity) ||
			a.name.localeCompare(b.name)
	);
	return {
		total: peers.length,
		online: peers.filter((peer) => peer.online).length,
		expiring: peers.filter((peer) => peer.expiresDays !== null && peer.expiresDays < KEY_SOON_DAYS)
			.length,
		peers
	};
}

/**
 * Tailscale : `/api/v2/tailnet/-/devices?fields=all`.
 * @param {any} answer
 * @param {number} [now]
 */
export function mapTailscale(answer, now = Date.now()) {
	const devices = Array.isArray(answer?.devices) ? answer.devices : [];
	return summary(
		devices.map((/** @type {any} */ device) => {
			const seenMs = since(device.lastSeen, now);
			return {
				name: String(device.hostname || String(device.name ?? '').split('.')[0] || '?'),
				os: String(device.os ?? ''),
				ip: ipv4(device.addresses),
				online:
					typeof device.connectedToControl === 'boolean'
						? device.connectedToControl
						: seenMs !== null && seenMs < RECENT_MS,
				seenMs,
				expiresDays: device.keyExpiryDisabled ? null : daysLeft(device.expires, now)
			};
		})
	);
}

/**
 * Headscale : `/api/v1/node`.
 * @param {any} answer
 * @param {number} [now]
 */
export function mapHeadscale(answer, now = Date.now()) {
	const nodes = Array.isArray(answer?.nodes) ? answer.nodes : [];
	return summary(
		nodes.map((/** @type {any} */ node) => ({
			name: String(node.givenName || node.name || '?'),
			os: '',
			ip: ipv4(node.ipAddresses),
			online: node.online === true,
			seenMs: since(node.lastSeen, now),
			expiresDays: daysLeft(node.expiry, now)
		}))
	);
}

/**
 * wg-easy (`/api/wireguard/client`) : clients WireGuard, en ligne si handshake récent (< 5 min).
 * @param {any} answer
 * @param {number} [now]
 */
export function mapWgeasy(answer, now = Date.now()) {
	const clients = Array.isArray(answer)
		? answer
		: Array.isArray(answer?.clients)
			? answer.clients
			: [];
	return summary(
		clients
			.filter((/** @type {any} */ c) => c && c.enabled !== false)
			.map((/** @type {any} */ c) => {
				const seenMs = since(c.latestHandshakeAt, now);
				return {
					name: String(c.name || c.id || '?'),
					os: 'WG',
					ip: String(c.address ?? ''),
					online: seenMs !== null && seenMs < RECENT_MS,
					seenMs,
					expiresDays: null
				};
			})
	);
}

/**
 * Une alerte par clé qui expire dans moins d'une semaine, ou déjà expirée.
 * @param {ReturnType<typeof summary> & { source?: string } | null | undefined} card
 */
export function remoteAlerts(card) {
	return (card?.peers ?? [])
		.filter((peer) => peer.expiresDays !== null && peer.expiresDays < KEY_SOON_DAYS)
		.map((peer) => ({
			id: `remote-key:${peer.name}`,
			title:
				/** @type {number} */ (peer.expiresDays) < 0
					? t('alert.remote.expired', { name: peer.name })
					: t('alert.remote.soon', { name: peer.name, days: peer.expiresDays }),
			meta: t('alert.remote.meta', { source: card?.source ?? 'tailscale' }),
			severity: /** @type {const} */ ('warning'),
			warn: true
		}));
}

/**
 * @param {'tailscale' | 'headscale' | 'wgeasy'} kind
 * @param {{ url?: string, key: string, tailnet?: string, insecure?: boolean }} config
 * @param {(url: string, options?: any) => Promise<any>} json
 * @param {() => Promise<Record<string, string>>} [wgeasyAuth]
 */
export function createRemote(kind, config, json, wgeasyAuth) {
	const headers = { Authorization: `Bearer ${config.key}` };
	if (kind === 'tailscale') {
		const tailnet = encodeURIComponent(config.tailnet || '-');
		return async () =>
			mapTailscale(
				await json(`https://api.tailscale.com/api/v2/tailnet/${tailnet}/devices?fields=all`, {
					headers,
					label: 'Tailscale'
				})
			);
	}
	const base = String(config.url).replace(/\/+$/, '');
	if (kind === 'wgeasy') {
		return async () => {
			const wgHeaders = wgeasyAuth ? await wgeasyAuth() : headers;
			return mapWgeasy(
				await json(`${base}/api/wireguard/client`, {
					headers: wgHeaders,
					insecure: config.insecure,
					label: 'wg-easy'
				})
			);
		};
	}
	return async () =>
		mapHeadscale(
			await json(`${base}/api/v1/node`, { headers, insecure: config.insecure, label: 'Headscale' })
		);
}
