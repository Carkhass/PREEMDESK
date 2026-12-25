/**
 * Historique Annuler / Rétablir pour les brouillons de plateau en mode édition.
 * Chaque clé (ex. `deskId:desktop`) garde sa pile d'états sérialisés pour rester isolée.
 */

/** @typedef {{ past: string[], future: string[] }} HistoryBucket */
/** @typedef {Record<string, HistoryBucket>} HistoryState */

/** @returns {HistoryState} */
export const createHistory = () => ({});

/**
 * @param {unknown} value
 * @returns {string}
 */
const freeze = (value) => JSON.stringify(value);

/**
 * Enregistre l'état précédent d'un changement si celui-ci modifie réellement le brouillon.
 * @param {HistoryState} state
 * @param {string} key
 * @param {unknown} before
 * @param {unknown} after
 * @param {number} [max]
 * @returns {HistoryState}
 */
export function recordChange(state, key, before, after, max = 50) {
	if (!before || !after) return state;
	const beforeJson = freeze(before);
	const afterJson = freeze(after);
	if (beforeJson === afterJson) return state;
	const prev = state[key] ?? { past: [], future: [] };
	if (prev.past[prev.past.length - 1] === beforeJson) return state;
	const past = [...prev.past, beforeJson].slice(-max);
	return { ...state, [key]: { past, future: [] } };
}

/**
 * @param {HistoryState} state
 * @param {string} key
 */
export const canUndoHistory = (state, key) => (state[key]?.past.length ?? 0) > 0;

/**
 * @param {HistoryState} state
 * @param {string} key
 */
export const canRedoHistory = (state, key) => (state[key]?.future.length ?? 0) > 0;

/**
 * Annule la dernière modification pour `key` et pousse `current` dans la pile Rétablir.
 * @template T
 * @param {HistoryState} state
 * @param {string} key
 * @param {T} current
 * @returns {{ state: HistoryState, value: T } | null}
 */
export function undoHistory(state, key, current) {
	const bucket = state[key];
	if (!bucket?.past.length) return null;
	const prevJson = bucket.past[bucket.past.length - 1];
	const nextState = {
		...state,
		[key]: {
			past: bucket.past.slice(0, -1),
			future: [freeze(current), ...bucket.future].slice(0, 50)
		}
	};
	return { state: nextState, value: JSON.parse(prevJson) };
}

/**
 * Rétablit la dernière modification annulée pour `key`.
 * @template T
 * @param {HistoryState} state
 * @param {string} key
 * @param {T} current
 * @returns {{ state: HistoryState, value: T } | null}
 */
export function redoHistory(state, key, current) {
	const bucket = state[key];
	if (!bucket?.future.length) return null;
	const [nextJson, ...restFuture] = bucket.future;
	const nextState = {
		...state,
		[key]: {
			past: [...bucket.past, freeze(current)].slice(-50),
			future: restFuture
		}
	};
	return { state: nextState, value: JSON.parse(nextJson) };
}
