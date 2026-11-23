/**
 * Plex sans Tautulli : flux en cours (`/status/sessions`) et derniers vus (`/status/sessions/history/all`),
 * dans la forme commune de la carte de lecture. Le jeton passe par l'en-tête `X-Plex-Token`, jamais par
 * l'adresse ; `Accept: application/json` fait répondre Plex en JSON plutôt qu'en XML.
 */

import { episodeTitle } from '#lib/format.js';

/** @param {string} token */
export const plexHeaders = (token) => ({
	'X-Plex-Token': String(token),
	Accept: 'application/json'
});

/**
 * Le titre d'un élément, comme pour Tautulli : « Série : Épisode S01E03 », « Artiste - Titre » ou le nom.
 * @param {any} item
 */
export function plexTitle(item) {
	if (!item) return '—';
	if (item.type === 'episode' && item.grandparentTitle)
		return episodeTitle(item.grandparentTitle, item.parentIndex, item.index, item.title);
	if (item.type === 'track' && item.grandparentTitle)
		return `${item.grandparentTitle} - ${item.title}`;
	return item.title ?? '—';
}

/** L'affiche : celle de la série pour un épisode. @param {any} item */
const posterOf = (item) => item?.grandparentThumb || item?.thumb || null;

/** @param {any} answer @returns {any[]} */
const metadataOf = (answer) => answer?.MediaContainer?.Metadata ?? [];

/**
 * Les flux en cours, et ce qu'ils débitent en octets par seconde, local ou distant selon Plex.
 * @param {any} answer Réponse de `/status/sessions`.
 * @param {string} name Nom de la source, pour retrouver l'affiche d'un flux.
 */
export function mapPlexSessions(answer, name) {
	let lan = 0;
	let wan = 0;
	const streams = metadataOf(answer).map((item) => {
		const paused = item.Player?.state === 'paused';
		// Plex compte en kbit/s.
		const bytes = ((Number(item.Session?.bandwidth) || 0) * 1000) / 8;
		if (!paused) {
			if (item.Session?.location === 'wan') wan += bytes;
			else lan += bytes;
		}
		const duration = Number(item.duration) || 0;
		return {
			id: `plex:${name}:${item.sessionKey ?? item.Session?.id ?? item.ratingKey}`,
			title: plexTitle(item),
			user: item.User?.title ?? '—',
			state: paused ? 'paused' : 'playing',
			progress: duration
				? Math.min(100, Math.round(((Number(item.viewOffset) || 0) / duration) * 100))
				: 0,
			decision:
				item.TranscodeSession &&
				(item.TranscodeSession.videoDecision === 'transcode' ||
					item.TranscodeSession.audioDecision === 'transcode')
					? 'transcode'
					: 'direct',
			player: item.Player?.title ?? item.Player?.product ?? '',
			poster: Boolean(posterOf(item)),
			source: 'plex'
		};
	});
	return { streams, bandwidth: { lan, wan } };
}

/**
 * Les derniers vus.
 * @param {any} answer Réponse de `/status/sessions/history/all`, le plus récent d'abord.
 * @param {Record<string, string>} users Noms des comptes, par identifiant.
 */
export function mapPlexHistory(answer, users) {
	return metadataOf(answer).map((item) => ({
		title: plexTitle(item),
		user: users[item.accountID] ?? '—',
		at: Number(item.viewedAt) || null,
		source: 'plex'
	}));
}

/**
 * @param {string} name Nom de la source sous `providers`.
 * @param {{ url: string, key: string, insecure?: boolean }} config
 * @param {(url: string, options?: any) => Promise<any>} json
 * @param {typeof import('./http.server.js').request} request
 */
export function createPlex(name, config, json, request) {
	const base = config.url.replace(/\/+$/, '');
	const headers = plexHeaders(config.key);
	/** @param {string} path */
	const get = (path) =>
		json(`${base}${path}`, { headers, insecure: config.insecure, label: 'Plex' });

	return {
		/** Flux en cours, et ce qu'ils débitent. */
		async streams() {
			return mapPlexSessions(await get('/status/sessions'), name);
		},

		/** @param {number} length */
		async history(length) {
			const [seen, accounts] = await Promise.all([
				get(
					`/status/sessions/history/all?sort=viewedAt:desc&X-Plex-Container-Start=0&X-Plex-Container-Size=${length}`
				),
				get('/accounts').catch(() => null)
			]);
			const users = Object.fromEntries(
				(accounts?.MediaContainer?.Account ?? []).map((/** @type {any} */ account) => [
					account.id,
					account.name
				])
			);
			return mapPlexHistory(seen, users).slice(0, length);
		},

		/**
		 * Affiche d'un flux en cours, et de lui seul : l'identifiant ne permet de demander rien d'autre.
		 * @param {string} sessionKey
		 * @returns {Promise<{ buffer: Buffer, type: string } | null>}
		 */
		async poster(sessionKey) {
			const item = metadataOf(await get('/status/sessions')).find(
				(entry) => String(entry.sessionKey ?? entry.Session?.id ?? entry.ratingKey) === sessionKey
			);
			const thumb = posterOf(item);
			if (!thumb) return null;
			const {
				status,
				buffer,
				headers: answer
			} = await request(
				`${base}/photo/:/transcode?width=240&height=360&minSize=1&upscale=1&url=${encodeURIComponent(thumb)}`,
				{
					headers: { 'X-Plex-Token': String(config.key) },
					insecure: config.insecure,
					binary: true,
					timeoutMs: 5000
				}
			);
			const type = String(answer?.['content-type'] ?? 'image/jpeg');
			return status === 200 && buffer && type.startsWith('image/') ? { buffer, type } : null;
		}
	};
}
