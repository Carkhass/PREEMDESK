/**
 * Silo par son API native (`/api/v2`, jamais ses ports compatibles Jellyfin) : flux en cours, derniers vus et
 * affiches, dans la forme commune de la carte de lecture. Avant la 1.0 de Silo, un champ peut manquer : chaque
 * lecture a son repli. Rien de ce que Silo dit des comptes, des appareils ou des adresses ne sort d'ici.
 */

import { episodeTitle } from '#lib/format.js';
import { DEFAULT_LAN, inRanges, parseAddress } from '#lib/zones.js';

/** La borne du client web de Silo : au-delà, un lecteur muet n'avance plus. */
const MAX_EXTRAPOLATION_S = 60;
/** Le maximum d'une page : au-delà, la carte ne montre de toute façon que « +N ». */
const SESSIONS_LIMIT = 200;

/** @param {string} key */
export const siloHeaders = (key) => ({ Authorization: `Bearer ${key}` });

/** @param {any} answer @returns {any[]} */
const itemsOf = (answer) => (Array.isArray(answer?.items) ? answer.items.filter(Boolean) : []);

/** @param {any} item Une lecture ou une ligne d'historique. */
const siloTitle = (item) =>
	item.series_title
		? episodeTitle(item.series_title, item.season_number, item.episode_number, item.media_title)
		: item.media_title || '—';

/**
 * Qui regarde : « compte · profil », une seule fois quand les deux portent le même nom.
 * @param {any} item Une lecture ou une ligne d'historique.
 */
function siloUser(item) {
	const [account, profile] = [item.username, item.profile_name].map((name) =>
		String(name ?? '').trim()
	);
	const same = account.toLowerCase() === profile.toLowerCase();
	return [account, same ? '' : profile].filter(Boolean).join(' · ') || '—';
}

/** @param {any} session @param {number} index */
const sessionId = (session, index) => String(session.session_id ?? index);

/**
 * L'avancement en %. Silo ne relève la position que toutes les 10 à 15 s : elle est prolongée depuis son heure.
 * @param {any} session
 * @param {number} now
 */
function progressOf(session, now) {
	const duration = Number(session.file_duration) || 0;
	if (duration <= 0) return 0;
	const observed = Date.parse(session.position_updated_at);
	const elapsed =
		session.is_paused || Number.isNaN(observed)
			? 0
			: Math.min(MAX_EXTRAPOLATION_S, Math.max(0, (now - observed) / 1000));
	const position = Math.max(0, Number(session.position_seconds) || 0) + elapsed;
	return Math.min(100, Math.round((position / duration) * 100));
}

/**
 * L'affiche : un chemin signé du serveur Silo. Une adresse complète ou un `//` mènerait ailleurs : refusé.
 * @param {any} session
 * @returns {string | null}
 */
function posterPath(session) {
	const path = session?.poster_url;
	return typeof path === 'string' && /^\/[^/\\]/.test(path) ? path : null;
}

/**
 * Les flux en cours, et ce qu'ils débitent en octets par seconde.
 * @param {any} answer Réponse de `/api/v2/admin/sessions`.
 * @param {string} name Nom de la source, pour retrouver l'affiche d'un flux.
 * @param {number} [now]
 */
export function mapSiloSessions(answer, name, now = Date.now()) {
	let lan = 0;
	let wan = 0;
	const streams = itemsOf(answer).map((session, index) => {
		if (!session.is_paused) {
			const bytes = ((Number(session.stream_bitrate_kbps) || 0) * 1000) / 8;
			// Silo sait d'où vient le lecteur ; sinon son adresse, et sans preuve il compte comme local.
			const address = session.stream_location ? null : parseAddress(session.client_ip);
			if (session.stream_location === 'remote' || (address && !inRanges(address, DEFAULT_LAN)))
				wan += bytes;
			else lan += bytes;
		}
		return {
			id: `silo:${name}:${sessionId(session, index)}`,
			title: siloTitle(session),
			user: siloUser(session),
			state: session.is_paused ? 'paused' : 'playing',
			progress: progressOf(session, now),
			decision:
				(session.effective_play_method ?? session.play_method) === 'transcode'
					? 'transcode'
					: 'direct',
			player: session.client_name || session.device_platform || '',
			poster: Boolean(posterPath(session)),
			source: 'silo'
		};
	});
	return { streams, bandwidth: { lan, wan } };
}

/**
 * Les derniers vus. `completed` n'est pas lu : Silo le dit vrai dès qu'on saute à la fin. Le jour où un temps
 * vu s'affiche, c'est `played_seconds`.
 * @param {any} answer Réponse de `/api/v2/admin/playback-history`, la plus récente d'abord.
 */
export const mapSiloHistory = (answer) =>
	itemsOf(answer).map((item) => ({
		title: siloTitle(item),
		user: siloUser(item),
		at: Math.round(Date.parse(item.ended_at) / 1000) || null,
		source: 'silo'
	}));

/**
 * @param {string} name Nom de la source sous `providers`.
 * @param {{ url: string, key: string }} config
 * @param {(url: string, options?: any) => Promise<any>} json
 * @param {typeof import('./http.server.js').request} request
 */
export function createSilo(name, config, json, request) {
	const base = config.url.replace(/\/+$/, '');
	/** @param {string} path */
	const get = (path) =>
		json(`${base}/api/v2/admin${path}`, { headers: siloHeaders(config.key), label: 'Silo' });
	const sessions = () => get(`/sessions?limit=${SESSIONS_LIMIT}`);

	return {
		/** Flux en cours, et ce qu'ils débitent. */
		async streams() {
			return mapSiloSessions(await sessions(), name);
		},

		/** @param {number} length */
		async history(length) {
			return mapSiloHistory(await get(`/playback-history?limit=${length}`));
		},

		/**
		 * Affiche d'un flux en cours, et de lui seul. Son chemin est relu à chaque fois, donc signé de frais, et
		 * demandé sans la clé : la signature suffit.
		 * @param {string} id
		 * @returns {Promise<{ buffer: Buffer, type: string } | null>}
		 */
		async poster(id) {
			const path = posterPath(
				itemsOf(await sessions()).find((session, index) => sessionId(session, index) === id)
			);
			if (!path) return null;
			const { status, buffer, headers } = await request(`${base}${path}`, {
				binary: true,
				timeoutMs: 5000
			});
			return status === 200 && buffer
				? { buffer, type: String(headers['content-type'] ?? 'image/webp') }
				: null;
		}
	};
}
