/**
 * Ce qu'on écoute, dans la forme des flux de la lecture en cours (`mapPlex`) : la musique de Navidrome (API
 * Subsonic, `getNowPlaying`) et les livres audio d'Audiobookshelf (`/api/users/online`, clé d'un
 * administrateur). Ni affiche ni transcodage : `poster: false`, `decision: 'direct'`.
 */
import { t } from '#lib/i18n/t.js';
import { createHash, randomBytes } from 'node:crypto';
import { splitLogin } from './json.js';

/**
 * @param {any} body réponse de `getNowPlaying.view?f=json`
 * @param {number} [stale] Minutes au-delà desquelles une entrée n'est plus en cours.
 */
export function mapNavidrome(body, stale = 15) {
	const entries = body?.['subsonic-response']?.nowPlaying?.entry;
	return (Array.isArray(entries) ? entries : [])
		.filter((entry) => entry?.title && (Number(entry.minutesAgo) || 0) <= stale)
		.map((entry) => ({
			id: `navidrome:${entry.id}:${entry.playerId ?? entry.username}`,
			title: entry.artist ? `${entry.artist} — ${entry.title}` : String(entry.title),
			user: entry.username ?? '—',
			state: 'playing',
			// Subsonic ne dit pas où en est le morceau.
			progress: 0,
			decision: 'direct',
			player: entry.playerName ?? '',
			poster: false,
			source: 'navidrome'
		}));
}

/** L'application d'Audiobookshelf signale où elle en est toutes les ~15 s pendant la lecture. */
const ABS_PLAYING_MS = 60_000;
/** Une session ouverte mais immobile reste en pause ce temps-là, puis quitte la carte. */
const ABS_PAUSED_MS = 10 * 60_000;

/**
 * Audiobookshelf garde une session ouverte bien après la pause : seul `updatedAt`, le dernier signe de
 * l'application, dit si le livre avance. Sans lui (version ancienne), la session est tenue pour en cours.
 * @param {any} body réponse de `/api/users/online`
 * @param {number} [now] En millisecondes.
 */
export function mapAudiobookshelf(body, now = Date.now()) {
	const users = new Map(
		(Array.isArray(body?.usersOnline) ? body.usersOnline : []).map((/** @type {any} */ user) => [
			user.id,
			user.username
		])
	);
	/** @type {any[]} */
	const sessions = Array.isArray(body?.openSessions) ? body.openSessions : [];
	const idle = (/** @type {any} */ session) =>
		Number.isFinite(session?.updatedAt) ? now - session.updatedAt : 0;
	return sessions
		.filter((session) => session?.displayTitle && idle(session) <= ABS_PAUSED_MS)
		.map((session) => {
			const duration = Number(session.duration) || 0;
			const at = Number(session.currentTime) || 0;
			return {
				id: `audiobookshelf:${session.id}`,
				title: session.displayAuthor
					? `${session.displayAuthor} — ${session.displayTitle}`
					: String(session.displayTitle),
				user: session.user?.username ?? users.get(session.userId) ?? '—',
				state: idle(session) <= ABS_PLAYING_MS ? 'playing' : 'paused',
				progress: duration ? Math.min(100, Math.round((at / duration) * 100)) : 0,
				decision: 'direct',
				player: session.deviceInfo?.clientName ?? session.deviceInfo?.deviceName ?? '',
				poster: false,
				source: 'audiobookshelf'
			};
		});
}

/**
 * @param {{ url: string, login: string, insecure?: boolean }} config
 * @param {ReturnType<typeof import('./json.js').jsonClient>} json
 */
export function createNavidrome(config, json) {
	const base = config.url.replace(/\/+$/, '');
	return async () => {
		const { user, password } = splitLogin(config.login);
		// Le mot de passe ne voyage pas : un jeton salé (md5, ce que demande Subsonic), neuf à chaque appel.
		const salt = randomBytes(6).toString('hex');
		const token = createHash('md5')
			.update(password + salt)
			.digest('hex');
		const query = new URLSearchParams({
			u: user,
			t: token,
			s: salt,
			v: '1.16.1',
			c: 'preemdesk',
			f: 'json'
		});
		const body = await json(`${base}/rest/getNowPlaying.view?${query}`, {
			label: 'Navidrome',
			insecure: config.insecure
		});
		if (body?.['subsonic-response']?.status !== 'ok') {
			throw new Error(
				t('{name} : {message}', {
					name: 'Navidrome',
					message: body?.['subsonic-response']?.error?.message ?? t('refusé')
				})
			);
		}
		return mapNavidrome(body);
	};
}

/**
 * @param {{ url: string, key: string }} config
 * @param {ReturnType<typeof import('./json.js').jsonClient>} json
 */
export function createAudiobookshelfSessions(config, json) {
	const url = `${config.url.replace(/\/+$/, '')}/api/users/online`;
	return async () =>
		mapAudiobookshelf(
			await json(url, {
				label: 'Audiobookshelf',
				headers: { Authorization: `Bearer ${config.key}` }
			})
		);
}
