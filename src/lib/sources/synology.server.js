import { t } from '#lib/i18n/t.js';
import { request } from '#lib/providers/http.server.js';
import { jsonClient } from '#lib/providers/json.js';
import { createSynology } from '#lib/providers/synology.js';

/**
 * Le test de Synology : une session, puis le modèle et la version de DSM.
 * @param {Record<string, unknown>} values
 * @param {(error: unknown) => string} readError
 * @returns {Promise<{ ok: boolean, message: string }>}
 */
export async function probe(values, readError) {
	const started = Date.now();
	const synology = createSynology(
		{
			url: String(values.url ?? ''),
			login: String(values.login ?? ''),
			insecure: values.insecure === true
		},
		jsonClient(request)
	);
	try {
		const info = await synology.probe();
		return {
			ok: true,
			message: t('connecté en {ms} ms · {model} ({version_string})', {
				ms: Date.now() - started,
				model: info?.model ?? 'Synology',
				version_string: info?.version_string ?? 'DSM'
			})
		};
	} catch (error) {
		const message = error instanceof Error ? error.message : '';
		if (/HTTP 404/.test(message))
			return { ok: false, message: t("ce n'est pas DSM à cette adresse") };
		return { ok: false, message: message.startsWith('Synology :') ? message : readError(error) };
	}
}
