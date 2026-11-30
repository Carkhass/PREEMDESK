import { t } from '#lib/i18n/t.js';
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
	if (seconds < 60) return t('time.s', { n: seconds });
	if (seconds < 3600) return t('time.min', { n: Math.floor(seconds / 60) });
	if (seconds < 86400) return t('time.h', { n: Math.floor(seconds / 3600) });
	return t('time.d', { n: Math.floor(seconds / 86400) });
}

/**
 * @typedef {{ data?: unknown, age?: number, status?: string }} Served Une carte telle que le serveur la rend :
 *   `age`, l'âge de sa donnée au moment de la réponse.
 */

/**
 * L'instant, dans le temps du navigateur, où la donnée d'une carte a été relevée : son dernier relevé
 * s'il y en a un, sinon celle du rendu de la page. `null` sans donnée ni âge.
 * @param {(Served & { receivedAt: number }) | undefined} latest
 * @param {Served | undefined} initial
 * @param {number} loadedAt L'instant du rendu de la page.
 */
export function updatedAtOf(latest, initial, loadedAt) {
	const widget = latest ?? initial;
	if (!widget?.data || typeof widget.age !== 'number') return null;
	return (latest ? latest.receivedAt : loadedAt) - widget.age;
}

/**
 * Les cartes à redemander tout de suite : jamais reçues alors que le premier rendu ne les a pas
 * attendues, ou plus vieilles que leur rythme (un desk qui revient, un onglet qui se réveille).
 * @param {string[]} keys
 * @param {Record<string, { receivedAt: number }>} fresh Les derniers relevés, par carte.
 * @param {Record<string, Served>} initial Les cartes du rendu de la page.
 * @param {(key: string) => number} refreshOf Le rythme d'une carte, en secondes.
 * @param {number} loadedAt
 * @param {number} now
 */
export function staleKeys(keys, fresh, initial, refreshOf, loadedAt, now) {
	return keys.filter(
		(key) =>
			(!fresh[key] && initial[key]?.status === 'loading') ||
			now - (fresh[key]?.receivedAt ?? loadedAt) > refreshOf(key) * 1000
	);
}
