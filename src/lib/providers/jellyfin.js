/**
 * Jellyfin, et Emby dont il est issu (même API, authentifié par `X-Emby-Token`) : flux en cours et
 * derniers vus, dans la forme commune de la carte de lecture.
 * L'authentification passe par l'en-tête `Authorization: MediaBrowser Token="…"` : Jellyfin 12 refuse
 * les anciennes façons (`X-Emby-Token`, `?api_key=`), et celle-ci marche aussi avec les versions d'avant.
 */

import { episodeTitle } from '#lib/format.js';
import { DEFAULT_LAN, inRanges, parseAddress } from '#lib/zones.js';

/** Une session sans activité depuis plus longtemps n'est plus un flux. */
const ACTIVE_WITHIN_SECONDS = 960;
const TICKS_PER_SECOND = 10_000_000;
/** Ce qui compte comme « vu » dans le journal d'activité : noms de Jellyfin, puis d'Emby 4. */
const STOPPED = new Set(['VideoPlaybackStopped', 'AudioPlaybackStopped', 'playback.stop']);

/** @typedef {'jellyfin' | 'emby'} Flavor */

/** @param {string} key */
export const jellyfinHeaders = (key) => ({
	// Une clé Jellyfin est hexadécimale : un guillemet ne pourrait que casser l'en-tête.
	Authorization: `MediaBrowser Token="${String(key).replaceAll('"', '')}"`
});

/** @param {string} key */
export const embyHeaders = (key) => ({ 'X-Emby-Token': String(key) });

/**
 * Le titre d'un élément, à la manière de Tautulli : « Série : Épisode S01E03 » ou le nom seul.
 * @param {any} item
 */
export function jellyfinTitle(item) {
	if (!item) return '—';
	if (item.Type === 'Episode' && item.SeriesName)
		return episodeTitle(item.SeriesName, item.ParentIndexNumber, item.IndexNumber, item.Name);
	if (item.Type === 'Audio' && item.AlbumArtist) return `${item.AlbumArtist} - ${item.Name}`;
	return item.Name ?? '—';
}

/** L'affiche à montrer : celle de la série pour un épisode. @param {any} item */
function posterItem(item) {
	if (item?.SeriesId && item.SeriesPrimaryImageTag) return item.SeriesId;
	if (item?.ImageTags?.Primary) return item.Id;
	if (item?.AlbumId && item.AlbumPrimaryImageTag) return item.AlbumId;
	return null;
}

/**
 * Les sessions qui lisent quelque chose, dans la forme commune.
 * @param {any[]} sessions Réponse de `/Sessions`.
 * @param {string} name Nom de la source, pour retrouver l'affiche d'un flux.
 * @param {Flavor} [flavor]
 */
export function mapJellyfinSessions(sessions, name, flavor = 'jellyfin') {
	return (sessions ?? [])
		.filter((session) => session?.NowPlayingItem)
		.map((session) => {
			const item = session.NowPlayingItem;
			const state = session.PlayState ?? {};
			const total = Number(item.RunTimeTicks) || 0;
			const position = Number(state.PositionTicks) || 0;
			return {
				id: `${flavor}:${name}:${session.Id}`,
				title: jellyfinTitle(item),
				user: session.UserName ?? '—',
				state: state.IsPaused ? 'paused' : 'playing',
				progress: total ? Math.min(100, Math.round((position / total) * 100)) : 0,
				decision: state.PlayMethod === 'Transcode' ? 'transcode' : 'direct',
				player: session.DeviceName ?? session.Client ?? '',
				poster: Boolean(posterItem(item)),
				source: flavor
			};
		});
}

/**
 * Ce que débitent les flux, en octets par seconde, séparé comme chez Tautulli entre réseau local et
 * Internet, d'après l'adresse du lecteur. Jellyfin donne le débit du transcodage, sinon celui du fichier.
 * Un lecteur en pause ne débite rien ; une adresse illisible compte comme locale, faute de preuve.
 * @param {any[]} sessions Réponse de `/Sessions`.
 * @returns {{ lan: number, wan: number }}
 */
export function jellyfinBandwidth(sessions) {
	let lan = 0;
	let wan = 0;
	for (const session of sessions ?? []) {
		const item = session?.NowPlayingItem;
		if (!item || session.PlayState?.IsPaused) continue;
		const bits =
			Number(session.TranscodingInfo?.Bitrate) ||
			(item.MediaStreams ?? []).reduce(
				(/** @type {number} */ sum, /** @type {any} */ stream) =>
					sum + (Number(stream?.BitRate) || 0),
				0
			);
		const address = parseAddress(session.RemoteEndPoint);
		if (address && !inRanges(address, DEFAULT_LAN)) wan += bits / 8;
		else lan += bits / 8;
	}
	return { lan, wan };
}

/**
 * Les derniers vus, d'après le journal d'activité : une entrée par fin de lecture.
 * @param {any[]} entries Réponse de `/System/ActivityLog/Entries` (`Items`), la plus récente d'abord.
 * @param {Record<string, any>} items Éléments vus, par identifiant.
 * @param {Record<string, string>} users Noms des utilisateurs, par identifiant.
 * @param {number} length
 * @param {Flavor} [flavor]
 */
export function mapJellyfinHistory(entries, items, users, length, flavor = 'jellyfin') {
	return (entries ?? [])
		.filter((entry) => STOPPED.has(entry?.Type) && entry.ItemId)
		.slice(0, length)
		.map((entry) => ({
			title: jellyfinTitle(items[entry.ItemId]),
			user: users[entry.UserId] ?? '—',
			at: Math.round(Date.parse(entry.Date) / 1000) || null,
			source: flavor
		}));
}

/**
 * @param {string} name Nom de la source sous `providers`.
 * @param {{ url: string, key: string }} config
 * @param {(url: string, options?: any) => Promise<any>} json
 * @param {typeof import('./http.server.js').request} request
 * @param {Flavor} [flavor]
 */
export function createJellyfin(name, config, json, request, flavor = 'jellyfin') {
	const headers = flavor === 'emby' ? embyHeaders(config.key) : jellyfinHeaders(config.key);
	const label = flavor === 'emby' ? 'Emby' : 'Jellyfin';
	/** @param {string} path */
	const get = (path) => json(`${config.url}${path}`, { headers, label });

	return {
		/** Flux en cours, et ce qu'ils débitent. */
		async streams() {
			const sessions = await get(`/Sessions?activeWithinSeconds=${ACTIVE_WITHIN_SECONDS}`);
			return {
				streams: mapJellyfinSessions(sessions, name, flavor),
				bandwidth: jellyfinBandwidth(sessions)
			};
		},

		/** @param {number} length */
		async history(length) {
			const log = await get(`/System/ActivityLog/Entries?limit=${length * 4}&hasUserId=true`);
			const entries = (log?.Items ?? []).filter((/** @type {any} */ entry) =>
				STOPPED.has(entry?.Type)
			);
			const ids = [...new Set(entries.map((/** @type {any} */ entry) => entry.ItemId))]
				.filter(Boolean)
				.slice(0, length);
			const [found, people] = await Promise.all([
				ids.length ? get(`/Items?ids=${ids.join(',')}&enableImages=false`) : { Items: [] },
				get('/Users')
			]);
			const items = Object.fromEntries(
				(found?.Items ?? []).map((/** @type {any} */ item) => [item.Id, item])
			);
			// Emby 4.8 répond `{ Items }`, Jellyfin une liste.
			const users = Object.fromEntries(
				(Array.isArray(people) ? people : (people?.Items ?? [])).map((/** @type {any} */ user) => [
					user.Id,
					user.Name
				])
			);
			return mapJellyfinHistory(entries, items, users, length, flavor);
		},

		/**
		 * Affiche d'un flux en cours, et de lui seul : l'identifiant ne permet de demander rien d'autre.
		 * @param {string} sessionId
		 * @returns {Promise<{ buffer: Buffer, type: string } | null>}
		 */
		async poster(sessionId) {
			const sessions = await get(`/Sessions?activeWithinSeconds=${ACTIVE_WITHIN_SECONDS}`);
			const session = (sessions ?? []).find((/** @type {any} */ item) => item.Id === sessionId);
			const id = posterItem(session?.NowPlayingItem);
			if (!id) return null;
			const {
				status,
				buffer,
				headers: answer
			} = await request(
				`${config.url}/Items/${encodeURIComponent(id)}/Images/Primary?maxHeight=360&maxWidth=240`,
				{ headers, binary: true, timeoutMs: 5000 }
			);
			return status === 200 && buffer
				? { buffer, type: String(answer['content-type'] ?? 'image/jpeg') }
				: null;
		}
	};
}
