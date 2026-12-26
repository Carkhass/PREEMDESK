import { t } from '#lib/i18n/t.js';
import { request } from '#lib/providers/http.server.js';
import { createFrigate } from '#lib/providers/frigate.js';

/**
 * Le test de Frigate : sa version, après connexion s'il a des identifiants (port 8971).
 * @param {Record<string, unknown>} values
 * @param {(error: unknown) => string} readError
 * @returns {Promise<{ ok: boolean, message: string }>}
 */
export async function probe(values, readError) {
	const started = Date.now();
	const frigate = createFrigate(
		{
			url: String(values.url ?? ''),
			login: values.login ? String(values.login) : undefined,
			insecure: values.insecure === true
		},
		request
	);
	try {
		const version = await frigate.version();
		return {
			ok: true,
			message: t('connecté en {ms} ms · Frigate {version}', { ms: Date.now() - started, version })
		};
	} catch (error) {
		const message = /** @type {Error} */ (error)?.message ?? '';
		return { ok: false, message: message.startsWith('Frigate') ? message : readError(error) };
	}
}
