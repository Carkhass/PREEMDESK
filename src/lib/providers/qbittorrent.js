import { t } from '#lib/i18n/t.js';
import { DEFAULT_DONE_COUNT } from '#lib/config/instances.js';
import { sharedSession } from './sessions.js';
import { splitLogin } from './json.js';

const DAY = 86400;
/** Ce que qBittorrent renvoie comme durée restante quand il n'en sait rien. */
const ETA_UNKNOWN = 8640000;
const ACTIVE_STATES = ['downloading', 'forcedDL', 'metaDL', 'forcedMetaDL'];
const BROKEN_STATES = ['error', 'missingFiles'];
/** Une liste plus longue ne se lit plus : le reste se compte. */
const MAX_LISTED = 30;
const HIDDEN_LOOKBACK = 300;
const TOTAL_TTL_MS = 10 * 60 * 1000;

/**
 * Bilan des torrents : un téléchargement bloqué compte s'il n'a rien reçu depuis `stalledDays`.
 * @param {any[]} torrents Les torrents inachevés suffisent (`filter=downloading`).
 * @param {number} stalledDays
 * @param {number} [now] Secondes.
 * @param {number} [total] Tous les torrents, terminés compris ; par défaut, ceux de la liste.
 */
export function mapTorrents(
	torrents,
	stalledDays,
	now = Date.now() / 1000,
	total = torrents.length
) {
	const stuck = torrents
		.filter((torrent) => torrent.state === 'stalledDL')
		.filter((torrent) => now - (torrent.last_activity || torrent.added_on) >= stalledDays * DAY)
		.map((torrent) => torrent.name);
	return {
		total,
		downloading: torrents.filter((torrent) =>
			['downloading', 'forcedDL', 'metaDL'].includes(torrent.state)
		).length,
		stuck,
		stalledDays
	};
}

/**
 * La carte Téléchargements : ce qui descend, ce qui est bloqué, les derniers terminés.
 * @param {any[]} waiting Les torrents inachevés, bloqués ou en erreur.
 * @param {any[]} finished Les derniers torrents terminés.
 * @param {number} stalledDays Au-delà, un blocage se signale.
 * @param {number} [now] Secondes.
 * @param {{ hidden?: string[], count?: number }} [done] Catégories écartées, et combien en garder.
 */
export function mapDownloads(
	waiting,
	finished,
	stalledDays,
	now = Date.now() / 1000,
	{ hidden = [], count = DEFAULT_DONE_COUNT } = {}
) {
	const seen = new Set();
	const unique = waiting.filter((torrent) => !seen.has(torrent.hash) && seen.add(torrent.hash));
	/** @param {any} torrent */
	const idleSince = (torrent) =>
		torrent.last_activity > 0 ? torrent.last_activity : torrent.added_on;
	const active = unique
		.filter((torrent) => ACTIVE_STATES.includes(torrent.state))
		.sort((a, b) => b.dlspeed - a.dlspeed);
	const stalled = unique
		.filter((torrent) => torrent.state === 'stalledDL' || BROKEN_STATES.includes(torrent.state))
		.sort((a, b) => idleSince(a) - idleSince(b));
	return {
		activeCount: active.length,
		stalledCount: stalled.length,
		stalledDays,
		active: active.slice(0, MAX_LISTED).map((torrent) => ({
			id: torrent.hash,
			name: torrent.name,
			progress: torrent.progress,
			speed: torrent.dlspeed,
			eta: torrent.eta >= 0 && torrent.eta < ETA_UNKNOWN ? torrent.eta : null
		})),
		stalled: stalled.slice(0, MAX_LISTED).map((torrent) => ({
			id: torrent.hash,
			name: torrent.name,
			progress: torrent.progress,
			agoMs: Math.max(0, now - idleSince(torrent)) * 1000,
			old: now - idleSince(torrent) >= stalledDays * DAY,
			broken: BROKEN_STATES.includes(torrent.state)
		})),
		done: finished
			.filter((torrent) => torrent.completion_on > 0 && !hidden.includes(torrent.category ?? ''))
			.sort((a, b) => b.completion_on - a.completion_on)
			.slice(0, count)
			.map((torrent) => ({
				id: torrent.hash,
				name: torrent.name,
				size: torrent.size,
				agoMs: Math.max(0, now - torrent.completion_on) * 1000
			}))
	};
}

/**
 * Client qBittorrent : session par cookie, partagée et rouverte quand elle expire.
 * @param {{ url: string, login: string, hideCategories?: string[], doneCount?: number }} options
 * @param {typeof import('./http.server.js').request} request
 */
export function createQbittorrent(
	{ url, login, hideCategories = [], doneCount = DEFAULT_DONE_COUNT },
	request
) {
	// Une session partagée par tout le processus (voir `sessions.js`), rouverte quand elle expire.
	const session = sharedSession(`qbittorrent|${url}|${login}`, async () => {
		const { user, password } = splitLogin(login);
		const { status, headers } = await request(`${url}/api/v2/auth/login`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/x-www-form-urlencoded', Referer: url },
			body: new URLSearchParams({ username: user, password }).toString()
		});
		const set = headers?.['set-cookie']?.[0];
		if (status >= 400 || !set)
			throw new Error(t('qBittorrent a refusé la connexion (HTTP {status})', { status }));
		return set.split(';')[0];
	});

	/** @param {string} path */
	async function read(path, retry = true) {
		const cookie = await session.get();
		const response = await request(`${url}${path}`, { headers: { Cookie: cookie } });
		if (response.status === 403 && retry) {
			await session.expire(cookie);
			return read(path, false);
		}
		if (response.status !== 200)
			throw new Error(t('qBittorrent a répondu HTTP {status}', { status: response.status }));
		return JSON.parse(response.body);
	}

	/**
	 * Le nombre de torrents ne bouge qu'au rythme des ajouts. Leur liste entière pèse des Mo pour des
	 * milliers de torrents : elle ne se relit que toutes les dix minutes.
	 */
	let counted = { at: -Infinity, total: 0 };
	async function total() {
		if (Date.now() - counted.at >= TOTAL_TTL_MS) {
			counted = { at: Date.now(), total: (await read('/api/v2/torrents/info')).length };
		}
		return counted.total;
	}

	return {
		/** Débits en cours, en octets par seconde. */
		speed: async () => {
			const info = await read('/api/v2/transfer/info');
			return { down: info.dl_info_speed ?? 0, up: info.up_info_speed ?? 0 };
		},
		/** @param {number} stalledDays */
		summary: async (stalledDays) => {
			const [waiting, all] = await Promise.all([
				read('/api/v2/torrents/info?filter=downloading'),
				total()
			]);
			return mapTorrents(waiting, stalledDays, undefined, all);
		},
		/**
		 * Filtrés par qBittorrent : une bibliothèque de milliers de torrents ne transite pas à chaque relevé.
		 * @param {number} stalledDays
		 */
		downloads: async (stalledDays) => {
			// Une catégorie masquée peut occuper tous les derniers rangs : il faut en lire davantage.
			const limit = hideCategories.length ? HIDDEN_LOOKBACK : doneCount;
			const [downloading, errored, finished, info, categories] = await Promise.all([
				read('/api/v2/torrents/info?filter=downloading'),
				read('/api/v2/torrents/info?filter=errored'),
				read(
					`/api/v2/torrents/info?filter=completed&sort=completion_on&reverse=true&limit=${limit}`
				),
				read('/api/v2/transfer/info'),
				read('/api/v2/torrents/categories')
			]);
			return {
				...mapDownloads([...downloading, ...errored], finished, stalledDays, undefined, {
					hidden: hideCategories,
					count: doneCount
				}),
				categories: Object.keys(categories).sort((a, b) => a.localeCompare(b)),
				hidden: hideCategories,
				doneCount,
				down: info.dl_info_speed ?? 0,
				up: info.up_info_speed ?? 0
			};
		}
	};
}
