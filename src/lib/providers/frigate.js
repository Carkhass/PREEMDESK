const RECENT_SECONDS = 30;

/** @param {number} seconds */
const clock = (seconds) =>
	new Date(seconds * 1000).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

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
				caption: last
					? `${eventLabel(last)} · ${clock(last.start_time)}`
					: 'aucun événement récent',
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
 * Frigate n'a pas de clé. Le navigateur ne le contacte jamais : les images passent par le serveur.
 * @param {{ url: string }} options
 * @param {ReturnType<typeof import('./json.js').jsonClient>} json
 * @param {typeof import('./http.server.js').request} request
 */
export function createFrigate({ url }, json, request) {
	/** @type {{ at: number, list: Promise<string[]> } | undefined} */
	let known;
	const names = () => {
		if (!known || Date.now() - known.at >= NAMES_TTL_MS) {
			const list = json(`${url}/api/config`, { label: 'Frigate' }).then((config) =>
				Object.keys(config.cameras ?? {})
			);
			known = { at: Date.now(), list };
			list.catch(() => (known = undefined));
		}
		return known.list;
	};
	/** @returns {Promise<any[]>} */
	const events = () => json(`${url}/api/events?limit=20`, { label: 'Frigate' });

	return {
		events,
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
			const { status, buffer } = await request(
				`${url}/api/${encodeURIComponent(id)}/latest.jpg?height=${height}&h=${height}`,
				{ binary: true, timeoutMs: 5000 }
			);
			return status === 200 ? (buffer ?? null) : null;
		}
	};
}
