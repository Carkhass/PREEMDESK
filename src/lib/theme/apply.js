import { goto } from '$app/navigation';
import { page } from '$app/state';
import { postEdits } from '#lib/ui/post-edits.js';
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

/**
 * Une option choisie sur une carte (ordre des services, durée du graphique…) : écrite dans le YAML quand la
 * page peut l'écrire, pour qu'elle reste au prochain chargement, sur tout appareil. Sinon (de l'extérieur, en
 * lecture seule, ou si l'écriture échoue), un aperçu dans l'adresse, comme avant.
 * @param {string} key
 * @param {string | number | boolean} value
 */
export async function chooseAppearance(key, value) {
	if (page.data.edit?.enabled) {
		const focused = /** @type {HTMLElement | null} */ (document.activeElement);
		const problem = await postEdits(page.data.configRevision, { appearance: { [key]: value } });
		if (!problem) {
			// L'aperçu de cette option quitte l'adresse : c'est le YAML qui la porte désormais.
			const params = new URLSearchParams(location.search);
			params.delete(key);
			const search = params.toString();
			await goto(search ? `?${search}` : '?', { replaceState: true, invalidateAll: true });
			focused?.focus();
			return;
		}
	}
	await applyAppearance(undefined, key, value);
}
