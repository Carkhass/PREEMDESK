/** Jamais moins : un widget très rapide ne doit pas se figer pour une simple réponse lente. */
const MIN_FROZEN_MS = 20000;
const MISSED_REFRESHES = 3;
const SERVED_REFRESHES = 2;

/**
 * Le serveur peut-il encore répondre avec cette valeur sans attendre un nouveau relevé ?
 * Toujours en deçà du seuil de `isFrozen` : une carte que personne ne regardait (onglet en
 * arrière-plan) ne doit pas se déclarer sans signal à son réveil alors que sa source va bien.
 * @param {number} ageMs
 * @param {number} refreshSeconds
 */
export function canServe(ageMs, refreshSeconds) {
	return ageMs < refreshSeconds * SERVED_REFRESHES * 1000;
}

/**
 * Une donnée est figée quand plusieurs relevés d'affilée n'ont rien apporté.
 * @param {number | null | undefined} updatedAt Millisecondes.
 * @param {number | null | undefined} refreshSeconds Rythme du widget ; sans rythme, jamais figé.
 * @param {number} now Millisecondes.
 */
export function isFrozen(updatedAt, refreshSeconds, now) {
	if (typeof updatedAt !== 'number' || !refreshSeconds) return false;
	return now - updatedAt > Math.max(refreshSeconds * MISSED_REFRESHES * 1000, MIN_FROZEN_MS);
}

/**
 * Durée écoulée, en clair : « 45 s », « 4 min », « 2 h », « 3 j ».
 * @param {number} ms
 */
export function elapsedLabel(ms) {
	const seconds = Math.max(0, Math.floor(ms / 1000));
	if (seconds < 60) return `${seconds} s`;
	if (seconds < 3600) return `${Math.floor(seconds / 60)} min`;
	if (seconds < 86400) return `${Math.floor(seconds / 3600)} h`;
	return `${Math.floor(seconds / 86400)} j`;
}
