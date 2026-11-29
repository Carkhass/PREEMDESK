/**
 * Ce qu'on écoute, dans la forme des flux de la lecture en cours (`mapPlex`) : la musique de Navidrome (API
 * Subsonic, `getNowPlaying`) et les livres audio d'Audiobookshelf (`/api/users/online`, clé d'un
 * administrateur). Ni affiche ni transcodage : `poster: false`, `decision: 'direct'`.
 */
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

/** @param {any} body réponse de `/api/users/online` */
export function mapAudiobookshelf(body) {
	const users = new Map(
		(Array.isArray(body?.usersOnline) ? body.usersOnline : []).map((/** @type {any} */ user) => [
			user.id,
			user.username
		])
	);
	/** @type {any[]} */
	const sessions = Array.isArray(body?.openSessions) ? body.openSessions : [];
	return sessions
		.filter((session) => session?.displayTitle)
		.map((session) => {
			const duration = Number(session.duration) || 0;
			const at = Number(session.currentTime) || 0;
			return {
				id: `audiobookshelf:${session.id}`,
				title: session.displayAuthor
					? `${session.displayAuthor} — ${session.displayTitle}`
					: String(session.displayTitle),
				user: session.user?.username ?? users.get(session.userId) ?? '—',
				state: 'playing',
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
			throw new Error(`Navidrome : ${body?.['subsonic-response']?.error?.message ?? 'refusé'}`);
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
