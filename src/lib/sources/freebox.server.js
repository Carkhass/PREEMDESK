import { t } from '#lib/i18n/t.js';
import { freeboxClient } from '#lib/providers/freebox.server.js';

/**
 * Le test de la Freebox ouvre une vraie session : le jeton de l'app, sa version d'API, et la ligne.
 * @param {Record<string, unknown>} values
 * @param {(error: unknown) => string} readError
 * @returns {Promise<{ ok: boolean, message: string }>}
 */
export async function probe(values, readError) {
	const started = Date.now();
	const url = String(values.url ?? '');
	const key = String(values.key ?? '');
	if (!key) return { ok: false, message: t('pas encore de jeton : APPAIRER d’abord') };
	try {
		const client = freeboxClient({ url, key }, 5000);
		const connection = await client.get('/connection/');
		const line =
			connection?.state === 'up'
				? t('ligne en service')
				: t('ligne : {state}', { state: connection?.state });
		const model = client.model();
		return {
			ok: true,
			message: t('connecté en {ms} ms{model} · {line}', {
				ms: Date.now() - started,
				model: model ? ` · ${model}` : '',
				line
			})
		};
	} catch (error) {
		// Un refus de la box (code en minuscules) se dit tel quel ; un souci de réseau, comme ailleurs.
		const code = String(/** @type {any} */ (error)?.code ?? '');
		const refused = /^[a-z_]+$/.test(code) || !code;
		return {
			ok: false,
			message: refused ? /** @type {Error} */ (error).message : readError(error)
		};
	}
}
