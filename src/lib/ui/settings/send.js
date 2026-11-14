import { invalidateAll } from '$app/navigation';

/**
 * Envoie un formulaire de réglages et traduit la réponse.
 * @param {string} url
 * @param {unknown} body
 * @returns {Promise<{
 *   ok: boolean,
 *   message?: string,
 *   errors?: { field: string, message: string }[],
 *   suggest?: { field: string, value: string, label: string }
 * }>} `suggest` : une valeur que le test propose de reprendre (l'empreinte d'une machine SSH).
 */
export async function send(url, body) {
	const response = await fetch(url, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(body)
	}).catch(() => null);
	if (!response) return { ok: false, message: 'Serveur injoignable.' };
	const result = await response.json().catch(() => null);
	if (response.status === 401) {
		await invalidateAll();
		return { ok: false, message: 'Session expirée.' };
	}
	if (response.status === 409) {
		await invalidateAll();
		return { ok: false, message: 'La configuration a changé ailleurs : vérifie, puis recommence.' };
	}
	if (!result) return { ok: false, message: `Refusé (${response.status}).` };
	if (result.ok === undefined) return { ok: false, message: result.message ?? 'Refusé.' };
	return result;
}

/** Après une écriture : la page relit l'état du serveur. */
export const refresh = () => invalidateAll();
