/**
 * Le débit lu dans un outil de test déjà installé, pour qui en a un : Speedtest Tracker ou MySpeed. Les deux
 * rendent la même forme que le test de Preemdesk : le dernier test réussi et la tendance des derniers.
 *
 * @typedef {{ at: number, down: number, up: number, ping: number | null, jitter: number | null, server: string }} Result
 * @typedef {{ last: Result | null, down: number[], up: number[], running: false, error: null, every: null, origin: string }} SpeedSource
 */

/** Les tests lus à chaque fois : un mois à raison d'un par jour, assez pour la tendance. */
const COUNT = 30;
/** Un outil de test change rarement : relu toutes les 5 minutes au plus. */
const TTL_MS = 5 * 60_000;

/** @param {unknown} value */
const num = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null);

/**
 * Les tests, du plus ancien au plus récent, en forme commune.
 * @param {Result[]} results
 * @param {string} origin
 * @returns {SpeedSource}
 */
function shaped(results, origin) {
	const sorted = results.filter((r) => Number.isFinite(r.at)).sort((a, b) => a.at - b.at);
	return {
		last: sorted.at(-1) ?? null,
		down: sorted.map((r) => r.down),
		up: sorted.map((r) => r.up),
		running: false,
		error: null,
		every: null,
		origin
	};
}

/**
 * Speedtest Tracker, `/api/v1/results` : débit en octets par seconde, latence en ms, détails sous `data`.
 * @param {any} body
 */
export function mapTracker(body) {
	const list = Array.isArray(body?.data) ? body.data : [];
	/** @type {Result[]} */
	const results = list.flatMap((/** @type {any} */ r) => {
		const down = num(r?.download);
		const up = num(r?.upload);
		if (r?.status !== 'completed' || down === null || up === null) return [];
		return [
			{
				at: Date.parse(r.created_at),
				down: Math.round(((down * 8) / 1e6) * 10) / 10,
				up: Math.round(((up * 8) / 1e6) * 10) / 10,
				ping: num(r.ping),
				jitter: num(r.data?.ping?.jitter),
				server: String(r.data?.server?.name ?? 'Speedtest Tracker')
			}
		];
	});
	return shaped(results, 'Speedtest Tracker');
}

/**
 * MySpeed, `/api/speedtests` : débit déjà en Mb/s ; un test raté porte `error` et des valeurs à -1.
 * @param {any} body
 */
export function mapMySpeed(body) {
	const list = Array.isArray(body) ? body : [];
	/** @type {Result[]} */
	const results = list.flatMap((/** @type {any} */ r) => {
		const down = num(r?.download);
		const up = num(r?.upload);
		if (r?.error || down === null || up === null || down < 0 || up < 0) return [];
		return [
			{
				at: Date.parse(r.created),
				down,
				up,
				ping: num(r.ping),
				jitter: num(r.jitter),
				server: String(r.serverName ?? 'MySpeed')
			}
		];
	});
	return shaped(results, 'MySpeed');
}

/**
 * La lecture d'une source de débit, gardée 5 minutes.
 * @param {'speedtest-tracker' | 'myspeed'} kind
 * @param {{ url: string, key?: string, password?: string }} config
 * @param {(url: string, options: { headers?: Record<string, string>, label?: string }) => Promise<any>} json
 */
export function createSpeedSource(kind, config, json) {
	/** @type {{ at: number, value: SpeedSource } | undefined} */
	let hit;
	return async () => {
		if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
		const value =
			kind === 'speedtest-tracker'
				? mapTracker(
						await json(
							`${config.url}/api/v1/results?per.page=${COUNT}&filter[status]=completed&sort=-created_at`,
							{
								headers: { Authorization: `Bearer ${config.key}`, Accept: 'application/json' },
								label: 'Speedtest Tracker'
							}
						)
					)
				: mapMySpeed(
						await json(`${config.url}/api/speedtests?limit=${COUNT}`, {
							headers: config.password ? { password: config.password } : {},
							label: 'MySpeed'
						})
					);
		hit = { at: Date.now(), value };
		return value;
	};
}
