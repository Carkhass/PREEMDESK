import { splitLogin } from './json.js';

const DAY = 86400;

/**
 * Bilan des torrents : un téléchargement bloqué compte s'il n'a rien reçu depuis `stalledDays`.
 * @param {any[]} torrents
 * @param {number} stalledDays
 * @param {number} [now] Secondes.
 */
export function mapTorrents(torrents, stalledDays, now = Date.now() / 1000) {
	const stuck = torrents
		.filter((torrent) => torrent.state === 'stalledDL')
		.filter((torrent) => now - (torrent.last_activity || torrent.added_on) >= stalledDays * DAY)
		.map((torrent) => torrent.name);
	return {
		total: torrents.length,
		downloading: torrents.filter((torrent) =>
			['downloading', 'forcedDL', 'metaDL'].includes(torrent.state)
		).length,
		stuck,
		stalledDays
	};
}

/**
 * Client qBittorrent : session par cookie, rouverte quand elle expire.
 * @param {{ url: string, login: string }} options
 * @param {typeof import('./http.server.js').request} request
 */
export function createQbittorrent({ url, login }, request) {
	/** @type {string | null} */
	let cookie = null;

	async function open() {
		const { user, password } = splitLogin(login);
		const { status, headers } = await request(`${url}/api/v2/auth/login`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/x-www-form-urlencoded', Referer: url },
			body: new URLSearchParams({ username: user, password }).toString()
		});
		const set = headers?.['set-cookie']?.[0];
		if (status >= 400 || !set)
			throw new Error(`qBittorrent a refusé la connexion (HTTP ${status})`);
		cookie = set.split(';')[0];
	}

	/** @param {string} path */
	async function read(path) {
		if (!cookie) await open();
		const call = () => request(`${url}${path}`, { headers: { Cookie: cookie ?? '' } });
		let response = await call();
		if (response.status === 403) {
			await open();
			response = await call();
		}
		if (response.status !== 200) throw new Error(`qBittorrent a répondu HTTP ${response.status}`);
		return JSON.parse(response.body);
	}

	return {
		/** Débits en cours, en octets par seconde. */
		speed: async () => {
			const info = await read('/api/v2/transfer/info');
			return { down: info.dl_info_speed ?? 0, up: info.up_info_speed ?? 0 };
		},
		/** @param {number} stalledDays */
		summary: async (stalledDays) => mapTorrents(await read('/api/v2/torrents/info'), stalledDays)
	};
}
