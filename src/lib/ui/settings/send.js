import { t } from '#lib/i18n/t.js';
import { invalidateAll } from '$app/navigation';

/**
 * Envoie un formulaire de réglages et traduit la réponse.
 * @param {string} url
 * @param {unknown} body
 * @param {'POST' | 'PUT' | 'DELETE'} [method]
 * @returns {Promise<{ ok: boolean, message?: string, errors?: { field: string, message: string }[] }>}
 */
export async function send(url, body, method = 'POST') {
	const response = await fetch(url, {
		method,
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(body)
	}).catch(() => null);
	if (!response) return { ok: false, message: t('Serveur injoignable.') };
	const result = await response.json().catch(() => null);
	if (response.status === 401) {
		await invalidateAll();
		return { ok: false, message: t('Session expirée.') };
	}
	if (response.status === 409) {
		await invalidateAll();
		return {
			ok: false,
			message: t('La configuration a changé ailleurs : vérifie, puis recommence.')
		};
	}
	if (!result) return { ok: false, message: t('Refusé ({status}).', { status: response.status }) };
	if (result.ok === undefined) return { ok: false, message: result.message ?? t('Refusé.') };
	return result;
}

/** Après une écriture : la page relit l'état du serveur. */
export const refresh = () => invalidateAll();
