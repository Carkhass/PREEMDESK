/**
 * Un défaut jugé sur la durée : il n'alerte qu'après `afterMs` d'affilée, et ne se lève qu'après `clearMs`
 * sans y retomber. Un accroc isolé n'alerte pas, une panne entrecoupée de reprises ne fait qu'une alerte.
 * @typedef {{ since: number, failedAt: number, active: boolean } | null} Lasting `since` : début du défaut ;
 *   `failedAt` : dernier relevé en défaut. `null` : tout va bien.
 * @typedef {{ afterMs: number, clearMs: number }} Rule
 */

/**
 * L'état suivant, à chaque relevé.
 * @param {Lasting} state
 * @param {boolean} failing
 * @param {number} now Millisecondes.
 * @param {Rule} rule
 * @returns {Lasting}
 */
export function nextLasting(state, failing, now, { afterMs, clearMs }) {
	if (!failing) return state?.active && now - state.failedAt < clearMs ? state : null;
	const since = state?.since ?? now;
	return { since, failedAt: now, active: state?.active || now - since >= afterMs };
}

const holder = /** @type {any} */ (globalThis);
/** @returns {Map<string, Lasting>} Un état par défaut suivi, gardé quand la config change (et au rechargement du dev). */
const states = () => (holder.__preemdeskLasting ??= new Map());

/**
 * Ce défaut dure-t-il ? À appeler à chaque relevé, en défaut ou non.
 * @param {string} key
 * @param {boolean} failing
 * @param {Rule} rule
 */
export function isLasting(key, failing, rule) {
	const state = nextLasting(states().get(key) ?? null, failing, Date.now(), rule);
	if (state) states().set(key, state);
	else states().delete(key);
	return Boolean(state?.active);
}
