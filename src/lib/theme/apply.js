import { goto } from '$app/navigation';
import { page } from '$app/state';
import { appearanceQuery } from './appearance.js';

/**
 * Change une option en réécrivant l'adresse, sans perdre le focus clavier.
 * @param {import('./appearance.js').Appearance | undefined} appearance Par défaut, celle de la page.
 * @param {string} key
 * @param {string | number | boolean} value
 */
export async function applyAppearance(appearance, key, value) {
	const focused = /** @type {HTMLElement | null} */ (document.activeElement);
	const query = appearanceQuery(
		{ ...(appearance ?? page.data.appearance), [key]: value },
		page.data.appearanceDefaults
	);
	// Le desk affiché n'est pas un réglage, mais il reste dans l'adresse.
	const desk = page.url.searchParams.get('desk');
	const search = [query, desk ? `desk=${encodeURIComponent(desk)}` : ''].filter(Boolean).join('&');
	await goto(search ? `?${search}` : '?', { replaceState: true });
	focused?.focus();
}
