/**
 * L'alerte de température du processeur, avec une durée minimale et une hystérésis : les pointes d'un
 * turbo (quelques secondes à 82–84 °C sur un Intel récent) ne la déclenchent pas, et une température qui
 * oscille autour du seuil ne la fait pas clignoter. Elle naît quand la température reste au seuil
 * `cpuTemp` pendant `cpuTempMinutes`, et ne se rétablit que sous `cpuTempClear` (section `alerts:`).
 */

export const HEAT_DEFAULTS = { above: 85, minutes: 2, clear: 75 };

/**
 * @typedef {{ since: number | null, active: boolean }} Heat `since` : depuis quand la température tient le
 *   seuil, en millisecondes.
 */

/**
 * L'état suivant, à chaque relevé.
 * @param {Heat} state
 * @param {number | null | undefined} temp En °C ; absente, rien ne change.
 * @param {number} now Millisecondes.
 * @param {{ above: number, minutes: number, clear: number }} rule
 * @returns {Heat}
 */
export function nextHeat(state, temp, now, { above, minutes, clear }) {
	if (typeof temp !== 'number' || !Number.isFinite(temp)) return state;
	if (state.active) return temp < clear ? { since: null, active: false } : state;
	if (temp < above) return { since: null, active: false };
	const since = state.since ?? now;
	return { since, active: now - since >= minutes * 60_000 };
}

/**
 * La règle d'après la section `alerts:` du YAML, les défauts pour ce qu'elle ne dit pas.
 * @param {{ cpuTemp?: number, cpuTempMinutes?: number, cpuTempClear?: number }} thresholds
 */
export const heatRule = (thresholds) => ({
	above: thresholds.cpuTemp ?? HEAT_DEFAULTS.above,
	minutes: thresholds.cpuTempMinutes ?? HEAT_DEFAULTS.minutes,
	clear:
		thresholds.cpuTempClear ??
		Math.min(HEAT_DEFAULTS.clear, (thresholds.cpuTemp ?? HEAT_DEFAULTS.above) - 1)
});

const holder = /** @type {any} */ (globalThis);
/** @returns {Map<string, Heat>} Un état par machine, gardé entre les relevés (et les rechargements du dev). */
const states = () => (holder.__preemdeskHeat ??= new Map());

/**
 * Les mesures d'une machine, sa température du processeur jugée par la règle plutôt qu'à l'instant.
 * @param {string} machine
 * @param {any[] | undefined} metrics
 * @param {ReturnType<typeof heatRule>} rule
 * @param {number} [now]
 */
export function judgeHeat(machine, metrics, rule, now = Date.now()) {
	if (!metrics) return metrics;
	return metrics.map((metric) => {
		if (metric?.label !== 'cpu temp') return metric;
		const state = nextHeat(
			states().get(machine) ?? { since: null, active: false },
			metric.pct,
			now,
			rule
		);
		states().set(machine, state);
		return { ...metric, warn: state.active };
	});
}
