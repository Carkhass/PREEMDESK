import { goto } from '$app/navigation';
import { page } from '$app/state';
import { postEdits } from '#lib/ui/post-edits.js';
import { appearanceQuery } from './appearance.js';
import { preview } from './preview.svelte.js';

/**
 * Change une option en aperçu, sans perdre le focus clavier. Qui peut enregistrer la garde dans la mémoire
 * de l'onglet ; les autres (de l'extérieur, en lecture seule) dans l'adresse, seul endroit où elle tient.
 * @param {import('./appearance.js').Appearance | undefined} appearance Par défaut, celle de la page.
 * @param {string} key
 * @param {string | number | boolean} value
 */
export async function applyAppearance(appearance, key, value) {
	const next = { ...(appearance ?? page.data.appearance), [key]: value };
	if (page.data.edit?.enabled) {
		const loaded = /** @type {Record<string, unknown>} */ (page.data.appearance);
		preview.values = Object.fromEntries(
			Object.entries(next).filter(([name, choice]) => loaded[name] !== choice)
		);
		return;
	}
	const focused = /** @type {HTMLElement | null} */ (document.activeElement);
	const query = appearanceQuery(next, page.data.appearanceDefaults);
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
			delete preview.values[key];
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
