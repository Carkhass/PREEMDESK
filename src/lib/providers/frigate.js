import { sharedSession } from './sessions.js';
import { splitLogin, unreachable } from './json.js';

const RECENT_SECONDS = 30;

/**
 * @param {any} event
 * @returns {string} Ex. « person · 86 % ».
 */
export function eventLabel(event) {
	const score = event.data?.score ?? event.top_score;
	return typeof score === 'number'
		? `${event.label} · ${Math.round(score * 100)} %`
		: String(event.label);
}

/**
 * @param {string[]} names Caméras connues de Frigate.
 * @param {any[]} events Du plus récent au plus ancien.
 * @param {{ only?: string[], now?: number }} [options] `now` en secondes.
 */
export function mapCameras(names, events, { only, now = Date.now() / 1000 } = {}) {
	const shown = only?.length ? names.filter((name) => only.includes(name)) : names;
	return {
		updated: Math.round(now),
		event: events.some((event) => now - event.start_time <= RECENT_SECONDS),
		cams: shown.map((name) => {
			const last = events.find((event) => event.camera === name);
			return {
				id: name,
				name: name.toUpperCase(),
				caption: last ? eventLabel(last) : 'aucun événement récent',
				// L'heure de la détection, en millisecondes : le navigateur l'écrit dans son fuseau.
				...(last && { seen: last.start_time * 1000 }),
				// Une détection toute fraîche : la carte qui montre cette caméra s'anime, pas les autres.
				recent: Boolean(last && now - last.start_time <= RECENT_SECONDS)
			};
		})
	};
}

/** Les hauteurs d'image qu'on demande à Frigate : une vignette n'a pas besoin de l'image entière. */
export const CAMERA_HEIGHTS = [240, 360, 480, 720];

/**
 * La hauteur d'image à demander pour une vignette de `px` pixels réels : le premier palier qui la couvre.
 * @param {unknown} px
 */
export function cameraHeight(px) {
	const wanted = Number(px);
	if (!Number.isFinite(wanted) || wanted <= 0) return 360;
	return CAMERA_HEIGHTS.find((height) => height >= wanted) ?? CAMERA_HEIGHTS.at(-1);
}

/** La liste des caméras change rarement : elle n'est pas relue pour chaque image. */
const NAMES_TTL_MS = 60000;

/**
 * Frigate, sans identifiants par son port interne (5000), ou avec par son port authentifié (8971, en
 * https, souvent auto-signé) : `POST /api/login` rend un cookie `frigate_token`, partagé par tout le
 * processus et rouvert quand Frigate le refuse. Le navigateur ne contacte jamais Frigate : les images et
 * le direct passent par le serveur.
 * @param {{ url: string, login?: string, insecure?: boolean }} options
 * @param {typeof import('./http.server.js').request} request
 */
export function createFrigate({ url, login, insecure = false }, request) {
	const session = login
		? sharedSession(`frigate|${url}|${login}`, async () => {
				const { user, password } = splitLogin(login);
				const { status, headers } = await request(`${url}/api/login`, {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ user, password }),
					insecure,
					timeoutMs: 5000
				});
				// `frigate_token` en pratique ; la documentation ne nomme pas le cookie : à défaut, le premier.
				const pairs = (headers?.['set-cookie'] ?? []).map((line) => line.split(';')[0]);
				const cookie = pairs.find((pair) => pair.startsWith('frigate_token=')) ?? pairs[0];
				if (status >= 400 || !cookie) {
					throw new Error(
						status === 401 || status === 400
							? 'Frigate : identifiants refusés'
							: `Frigate a refusé la connexion (HTTP ${status})`
					);
				}
				return cookie;
			})
		: null;

	/**
	 * Une lecture, avec la session s'il en faut une : un refus (401) la rouvre une fois.
	 * @param {string} path
	 * @param {{ binary?: boolean, timeoutMs?: number }} [options]
	 */
	async function get(path, options = {}, retry = true) {
		const cookie = session ? await session.get() : null;
		const response = await request(`${url}${path}`, {
			...options,
			insecure,
			headers: cookie ? { Cookie: cookie } : {}
		}).catch((error) => {
			throw new Error(unreachable('Frigate', error));
		});
		if (response.status === 401 && session && cookie && retry) {
			await session.expire(cookie);
			return get(path, options, false);
		}
		return response;
	}
	/** @param {string} path */
	async function json(path) {
		const { status, body } = await get(path);
		if (status === 401) throw new Error('Frigate : identifiants refusés');
		if (status !== 200) throw new Error(`Frigate a répondu HTTP ${status}`);
		return JSON.parse(body);
	}

	/** @type {{ at: number, list: Promise<string[]> } | undefined} */
	let known;
	const names = () => {
		if (!known || Date.now() - known.at >= NAMES_TTL_MS) {
			const list = json('/api/config').then((config) => Object.keys(config.cameras ?? {}));
			known = { at: Date.now(), list };
			list.catch(() => (known = undefined));
		}
		return known.list;
	};
	/** @returns {Promise<any[]>} */
	const events = () => json('/api/events?limit=20');

	return {
		events,
		/** La version de Frigate, en texte : le test de connexion des réglages, session comprise. */
		version: async () => {
			const { status, body } = await get('/api/version', { timeoutMs: 6000 });
			if (status === 401) throw new Error('Frigate : identifiants refusés');
			if (status !== 200) throw new Error(`Frigate a répondu HTTP ${status}`);
			return body.trim().slice(0, 40);
		},
		/** @param {string[]} [only] */
		cameras: async (only) => mapCameras(await names(), await events(), { only }),
		/**
		 * Dernière image d'une caméra connue ; `null` pour tout autre nom.
		 * @param {string} id
		 * @param {number} [height] Un palier de `CAMERA_HEIGHTS`.
		 */
		async image(id, height = 360) {
			if (!(await names()).includes(id)) return null;
			// `height` depuis Frigate 0.14, `h` avant : chacun ignore l'autre.
			const { status, buffer } = await get(
				`/api/${encodeURIComponent(id)}/latest.jpg?height=${height}&h=${height}`,
				{ binary: true, timeoutMs: 5000 }
			);
			return status === 200 ? (buffer ?? null) : null;
		},
		/**
		 * Le direct d'une caméra connue (MJPEG de Frigate, `/api/<caméra>`) : son adresse et la session,
		 * pour que notre serveur le relaie ; `null` pour tout autre nom.
		 * @param {string} id
		 * @param {number} [height] Un palier de `CAMERA_HEIGHTS`.
		 */
		async liveUrl(id, height = 360) {
			if (!(await names()).includes(id)) return null;
			const cookie = session ? await session.get() : null;
			return {
				url: `${url}/api/${encodeURIComponent(id)}?fps=${LIVE_FPS}&height=${height}&h=${height}`,
				headers: /** @type {Record<string, string>} */ (cookie ? { Cookie: cookie } : {}),
				insecure
			};
		}
	};
}

/** Images par seconde du direct : assez pour voir bouger, sans charger Frigate ni le réseau. */
export const LIVE_FPS = 5;

/** Les cadences d'image qu'une carte Caméras propose, en secondes : 0 pour le direct. */
export const CAMERA_EVERY = [0, 1, 5, 10, 30, 60, 300];
