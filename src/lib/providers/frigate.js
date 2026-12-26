import { t } from '#lib/i18n/t.js';
import { sharedSession } from './sessions.js';
import { splitLogin, unreachable } from './json.js';

const RECENT_SECONDS = 30;
/** Les détections d'une caméra que montre la lightbox. */
const RECENT_EVENTS = 6;
/** L'identifiant d'une détection de Frigate (`1795385511.350056-1hvwqe`) : rien d'autre ne part vers lui. */
export const EVENT_ID = /^[\w.-]{1,64}$/;
/** Ce qu'on demande d'une détection. */
export const EVENT_MEDIA = /** @type {const} */ (['thumbnail', 'snapshot', 'clip']);
/** Les ordres de PTZ que Preemdesk envoie à Frigate ; une position enregistrée passe par `preset_<nom>`. */
export const PTZ_MOVES = /** @type {const} */ ([
	'MOVE_UP',
	'MOVE_DOWN',
	'MOVE_LEFT',
	'MOVE_RIGHT',
	'ZOOM_IN',
	'ZOOM_OUT',
	'STOP'
]);

/**
 * Le flux go2rtc d'une caméra pour une qualité : `main` le flux de son direct dans Frigate (`live.streams`),
 * `sub` un sous-flux du même nom suivi de `_sub`, `-sub`, `_low` ou `_sd` (une vignette n'a pas besoin de
 * plus). Faute de l'un, l'autre ; `null` si go2rtc ne connaît aucun flux de cette caméra.
 * @param {string} camera
 * @param {any} cameraConfig `cameras.<nom>` de la config de Frigate.
 * @param {string[]} streams Les flux de go2rtc.
 * @param {'main' | 'sub'} quality
 */
export function pickStream(camera, cameraConfig, streams, quality) {
	const live = Object.values(cameraConfig?.live?.streams ?? {}).map(String);
	const main =
		live.find((name) => streams.includes(name)) ?? (streams.includes(camera) ? camera : null);
	const sub =
		['_sub', '-sub', '_low', '_sd']
			.map((suffix) => `${camera}${suffix}`)
			.find((name) => streams.includes(name)) ??
		live.find((name) => name !== main && streams.includes(name)) ??
		null;
	return quality === 'sub' ? (sub ?? main) : (main ?? sub);
}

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
				caption: last ? eventLabel(last) : t('aucun événement récent'),
				// L'heure de la détection, en millisecondes : le navigateur l'écrit dans son fuseau.
				...(last && { seen: last.start_time * 1000 }),
				// Ses dernières détections, pour la lightbox : quoi et quand.
				events: events
					.filter((event) => event.camera === name)
					.slice(0, RECENT_EVENTS)
					.map((event) => ({
						id: String(event.id),
						label: eventLabel(event),
						at: event.start_time * 1000,
						snapshot: event.has_snapshot === true,
						clip: event.has_clip === true
					})),
				// Une détection toute fraîche : la carte qui montre cette caméra s'anime, pas les autres.
				recent: Boolean(last && now - last.start_time <= RECENT_SECONDS)
			};
		})
	};
}

/** La chronologie de la lightbox : les dernières heures d'une caméra. */
export const TIMELINE_HOURS = 24;
/** Un clip de l'enregistrement ne dépasse pas dix minutes : Frigate l'assemble à la demande. */
export const MAX_CLIP_SECONDS = 600;
/** Deux segments d'enregistrement séparés de moins que ça se lisent comme un seul. */
const SPAN_GAP_SECONDS = 2;

/**
 * La chronologie d'une caméra entre `from` et `to` (en secondes) : ce que Frigate a enregistré, en plages
 * continues, et ses alertes et détections (`/api/review`), de la plus ancienne à la plus récente. Des
 * nombres seulement : le navigateur écrit les heures dans son fuseau.
 * @param {any[] | null | undefined} reviews `/api/review` de Frigate.
 * @param {any[] | null | undefined} recordings `/api/<caméra>/recordings` de Frigate.
 * @param {number} from
 * @param {number} to
 */
export function mapTimeline(reviews, recordings, from, to) {
	const clamp = (/** @type {number} */ t) => Math.min(to, Math.max(from, t));
	/** @type {[number, number][]} */
	const spans = [];
	for (const segment of [...(recordings ?? [])].sort((a, b) => a.start_time - b.start_time)) {
		const start = Number(segment.start_time);
		const end = Number(segment.end_time);
		if (!Number.isFinite(start) || !Number.isFinite(end) || end <= from || start >= to) continue;
		const last = spans.at(-1);
		if (last && start - last[1] <= SPAN_GAP_SECONDS) last[1] = Math.max(last[1], clamp(end));
		else spans.push([clamp(start), clamp(end)]);
	}
	return {
		from,
		to,
		spans: spans.map(([start, end]) => [Math.floor(start), Math.ceil(end)]),
		reviews: (reviews ?? [])
			.filter((item) => Number.isFinite(item?.start_time) && item.start_time < to)
			.map((item) => ({
				id: String(item.id),
				start: Math.floor(clamp(item.start_time)),
				// Une alerte en cours n'a pas encore de fin.
				end: Math.ceil(clamp(Number.isFinite(item.end_time) ? item.end_time : to)),
				severity: item.severity === 'alert' ? 'alert' : 'detection',
				label: (item.data?.objects ?? []).map(String).join(', ') || String(item.severity ?? '')
			}))
			.filter((item) => item.end > from)
			.sort((a, b) => a.start - b.start)
	};
}

/**
 * La plage d'un clip demandée par le navigateur, en secondes entières, ou `null` si elle ne tient pas :
 * dans les dernières `TIMELINE_HOURS` heures, d'une seconde à `MAX_CLIP_SECONDS`.
 * @param {unknown} start
 * @param {unknown} end
 * @param {number} [now] En secondes.
 */
export function clipRange(start, end, now = Date.now() / 1000) {
	const from = Math.floor(Number(start));
	const to = Math.ceil(Number(end));
	if (!Number.isFinite(from) || !Number.isFinite(to)) return null;
	if (to - from < 1 || to - from > MAX_CLIP_SECONDS) return null;
	if (from < now - TIMELINE_HOURS * 3600 - MAX_CLIP_SECONDS || to > now + 60) return null;
	return { start: from, end: to };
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
							? t('Frigate : identifiants refusés')
							: t('Frigate a refusé la connexion (HTTP {status})', { status })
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
		if (status === 401) throw new Error(t('Frigate : identifiants refusés'));
		if (status !== 200) throw new Error(t('Frigate a répondu HTTP {status}', { status }));
		return JSON.parse(body);
	}

	/** @type {{ at: number, config: Promise<any> } | undefined} */
	let known;
	/** La config de Frigate : ses caméras et leurs flux du direct, relue chaque minute au plus. */
	const frigateConfig = () => {
		if (!known || Date.now() - known.at >= NAMES_TTL_MS) {
			const config = json('/api/config');
			known = { at: Date.now(), config };
			config.catch(() => (known = undefined));
		}
		return known.config;
	};
	/** @returns {Promise<string[]>} */
	const names = async () => Object.keys((await frigateConfig()).cameras ?? {});
	/** @type {{ at: number, list: Promise<string[]> } | undefined} */
	let go2rtc;
	/** Les flux que go2rtc connaît, relus chaque minute au plus ; vide sans go2rtc. */
	const streams = () => {
		if (!go2rtc || Date.now() - go2rtc.at >= NAMES_TTL_MS) {
			const list = json('/api/go2rtc/streams')
				.then((found) => Object.keys(found ?? {}))
				.catch(() => []);
			go2rtc = { at: Date.now(), list };
		}
		return go2rtc.list;
	};
	/** @returns {Promise<any[]>} */
	const events = () => json('/api/events?limit=20');

	return {
		events,
		/** La version de Frigate, en texte : le test de connexion des réglages, session comprise. */
		version: async () => {
			const { status, body } = await get('/api/version', { timeoutMs: 6000 });
			if (status === 401) throw new Error(t('Frigate : identifiants refusés'));
			if (status !== 200) throw new Error(t('Frigate a répondu HTTP {status}', { status }));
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
		 * Une détection d'une caméra : sa miniature ou son instantané (des octets), ou l'adresse de son clip, que
		 * notre serveur relaie. `null` si la détection n'est pas de cette caméra.
		 * @param {string} camera
		 * @param {string} id
		 * @param {(typeof EVENT_MEDIA)[number]} kind
		 */
		async eventMedia(camera, id, kind) {
			if (!EVENT_ID.test(id) || !EVENT_MEDIA.includes(kind)) return null;
			const event = await json(`/api/events/${encodeURIComponent(id)}`).catch(() => null);
			if (event?.camera !== camera) return null;
			const path = `/api/events/${encodeURIComponent(id)}/${kind}.${kind === 'clip' ? 'mp4' : 'jpg'}`;
			if (kind === 'clip') {
				const cookie = session ? await session.get() : null;
				return {
					url: `${url}${path}`,
					headers: /** @type {Record<string, string>} */ (cookie ? { Cookie: cookie } : {}),
					insecure
				};
			}
			const { status, buffer } = await get(path, { binary: true, timeoutMs: 6000 });
			return status === 200 ? (buffer ?? null) : null;
		},
		/**
		 * La chronologie d'une caméra connue sur les dernières `TIMELINE_HOURS` heures : ce qui est enregistré
		 * et ses alertes ; `null` pour tout autre nom.
		 * @param {string} camera
		 */
		async timeline(camera) {
			if (!(await names()).includes(camera)) return null;
			const to = Math.floor(Date.now() / 1000);
			const from = to - TIMELINE_HOURS * 3600;
			const name = encodeURIComponent(camera);
			const [reviews, recordings] = await Promise.all([
				json(`/api/review?cameras=${name}&after=${from}&before=${to}&limit=500`),
				json(`/api/${name}/recordings?after=${from}&before=${to}`)
			]);
			return mapTimeline(reviews, recordings, from, to);
		},
		/**
		 * Un passage de l'enregistrement d'une caméra connue, que Frigate assemble en MP4 et que notre
		 * serveur relaie ; `null` pour tout autre nom.
		 * @param {string} camera
		 * @param {{ start: number, end: number }} range Vérifiée par `clipRange`.
		 */
		async recordingClip(camera, { start, end }) {
			if (!(await names()).includes(camera)) return null;
			const cookie = session ? await session.get() : null;
			return {
				url: `${url}/api/${encodeURIComponent(camera)}/start/${start}/end/${end}/clip.mp4`,
				headers: /** @type {Record<string, string>} */ (cookie ? { Cookie: cookie } : {}),
				insecure
			};
		},
		/**
		 * Ce qu'une caméra sait faire en PTZ (`pt`, `zoom`…) et ses positions enregistrées ; `null` sans PTZ.
		 * @param {string} camera
		 * @returns {Promise<{ features: string[], presets: string[] } | null>}
		 */
		async ptzInfo(camera) {
			if (!(await names()).includes(camera)) return null;
			const info = await json(`/api/${encodeURIComponent(camera)}/ptz/info`).catch(() => null);
			const features = Array.isArray(info?.features) ? info.features.map(String) : [];
			if (!features.length) return null;
			return {
				features,
				presets: Array.isArray(info.presets) ? info.presets.map(String) : []
			};
		},
		/** Le WebSocket de Frigate (`/ws`), où partent les ordres de PTZ, avec la session. */
		async socketTarget() {
			const cookie = session ? await session.get() : null;
			return {
				url: `${url.replace(/^http/, 'ws')}/ws`,
				headers: /** @type {Record<string, string>} */ (cookie ? { Cookie: cookie } : {}),
				insecure
			};
		},
		/**
		 * Le vrai direct d'une caméra connue : le WebSocket MSE de go2rtc que Frigate sert (`/live/mse/api/ws`),
		 * avec la session, pour que notre serveur le relaie ; `null` sans go2rtc ou pour tout autre nom.
		 * @param {string} id
		 * @param {'main' | 'sub'} quality
		 */
		async mseTarget(id, quality) {
			const config = await frigateConfig();
			if (!(id in (config.cameras ?? {}))) return null;
			const stream = pickStream(id, config.cameras[id], await streams(), quality);
			if (!stream) return null;
			const cookie = session ? await session.get() : null;
			return {
				url: `${url.replace(/^http/, 'ws')}/live/mse/api/ws?src=${encodeURIComponent(stream)}`,
				headers: /** @type {Record<string, string>} */ (cookie ? { Cookie: cookie } : {}),
				insecure
			};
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
