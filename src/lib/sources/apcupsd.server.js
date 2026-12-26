import { t } from '#lib/i18n/t.js';
import { readApcupsd } from '#lib/providers/apcupsd.server.js';

/**
 * apcupsd ne parle pas HTTP : le test demande `status` et lit le nom de l'onduleur.
 * @param {Record<string, unknown>} values
 * @param {(error: unknown) => string} readError
 * @returns {Promise<{ ok: boolean, message: string }>}
 */
export async function probe(values, readError) {
	const started = Date.now();
	try {
		const [ups] = await readApcupsd(String(values.host ?? ''));
		if (!ups.vars['ups.status']) {
			return { ok: false, message: t("apcupsd joint, mais il ne voit pas d'onduleur") };
		}
		return {
			ok: true,
			message: t('connecté en {ms} ms · {name}', { ms: Date.now() - started, name: ups.name })
		};
	} catch (error) {
		if (/** @type {any} */ (error)?.message === t('adresse invalide')) {
			return { ok: false, message: t('adresse invalide : hôte, ou hôte:port') };
		}
		return { ok: false, message: readError(error) };
	}
}
