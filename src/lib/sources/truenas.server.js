import { t } from '#lib/i18n/t.js';
import { truenasLink } from '#lib/providers/truenas-rpc.server.js';

/**
 * Le test de TrueNAS : connexion au WebSocket, clé, puis le nom et la version de la machine.
 * @param {Record<string, unknown>} values
 * @param {(error: unknown) => string} readError
 * @returns {Promise<{ ok: boolean, message: string }>}
 */
export async function probe(values, readError) {
	const started = Date.now();
	const link = truenasLink({
		url: String(values.url ?? ''),
		key: String(values.key ?? ''),
		insecure: values.insecure === true
	});
	try {
		const info = await link.call('system.info');
		return {
			ok: true,
			message: t('connecté en {ms} ms · {hostname} ({version})', {
				ms: Date.now() - started,
				hostname: info?.hostname ?? 'TrueNAS',
				version: info?.version ?? '?'
			})
		};
	} catch (error) {
		const message = error instanceof Error ? error.message : '';
		if (/Unexpected server response: 40[045]/.test(message)) {
			return { ok: false, message: t("pas d'API TrueNAS 25.04 ou plus à cette adresse") };
		}
		return { ok: false, message: message.startsWith('TrueNAS') ? message : readError(error) };
	}
}
