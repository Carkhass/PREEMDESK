import { t } from '#lib/i18n/t.js';
import { request } from '#lib/providers/http.server.js';
import { jsonClient } from '#lib/providers/json.js';
import { createGlances } from '#lib/providers/glances.js';

/**
 * Le test de Glances : le nom de la machine, par l'API v4 ou, à défaut, v3, identifiants compris.
 * @param {Record<string, unknown>} values
 * @param {(error: unknown) => string} readError
 * @returns {Promise<{ ok: boolean, message: string }>}
 */
export async function probe(values, readError) {
	const started = Date.now();
	const glances = createGlances(
		{
			url: String(values.url ?? ''),
			login: values.login ? String(values.login) : undefined,
			insecure: values.insecure === true
		},
		jsonClient(request)
	);
	try {
		const { name } = await glances.about();
		return {
			ok: true,
			message: t('connecté en {ms} ms · {name}', { ms: Date.now() - started, name })
		};
	} catch (error) {
		const message = error instanceof Error ? error.message : '';
		// Une réponse, mais pas l'API de Glances (ni v4 ni v3) : une autre application à cette adresse.
		if (/HTTP (404|405)/.test(message)) {
			return { ok: false, message: t("ce n'est pas Glances à cette adresse") };
		}
		return {
			ok: false,
			message: message.includes('HTTP 401') ? t('identifiants refusés') : readError(error)
		};
	}
}
