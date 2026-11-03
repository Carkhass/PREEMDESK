import { goto } from '$app/navigation';
import { page } from '$app/state';
import { appearanceQuery } from './appearance.js';

/**
 * Change une option en réécrivant l'adresse, sans perdre le focus clavier.
 * @param {import('./appearance.js').Appearance} appearance
 * @param {string} key
 * @param {string | number | boolean} value
 */
export async function applyAppearance(appearance, key, value) {
	const focused = /** @type {HTMLElement | null} */ (document.activeElement);
	const query = appearanceQuery({ ...appearance, [key]: value }, page.data.appearanceDefaults);
	await goto(query ? `?${query}` : '?', { replaceState: true });
	focused?.focus();
}
