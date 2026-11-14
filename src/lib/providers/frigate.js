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

/**
 * Frigate n'a pas de clé. Le navigateur ne le contacte jamais : les images passent par le serveur.
 * @param {{ url: string }} options
 * @param {ReturnType<typeof import('./json.js').jsonClient>} json
 * @param {typeof import('./http.server.js').request} request
 */
export function createFrigate({ url }, json, request) {
	const names = async () =>
		Object.keys((await json(`${url}/api/config`, { label: 'Frigate' })).cameras ?? {});
	/** @returns {Promise<any[]>} */
	const events = () => json(`${url}/api/events?limit=20`, { label: 'Frigate' });

	return {
		events,
		/** @param {string[]} [only] */
		cameras: async (only) => mapCameras(await names(), await events(), { only }),
		/**
		 * Dernière image d'une caméra connue ; `null` pour tout autre nom.
		 * @param {string} id
		 */
		async image(id) {
			if (!(await names()).includes(id)) return null;
			const { status, buffer } = await request(
				`${url}/api/${encodeURIComponent(id)}/latest.jpg?h=480`,
				{ binary: true, timeoutMs: 5000 }
			);
			return status === 200 ? (buffer ?? null) : null;
		}
	};
}
