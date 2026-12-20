import { request } from '#lib/providers/http.server.js';
import { jsonClient } from '#lib/providers/json.js';
import { createZabbix } from '#lib/providers/zabbix.js';

/**
 * Teste la connexion et la validité du jeton API Zabbix via `problem.get` en lecture seule.
 * @param {Record<string, unknown>} values
 * @param {(error: unknown) => string} readError
 * @returns {Promise<{ ok: boolean, message: string }>}
 */
export async function probe(values, readError) {
	const started = Date.now();
	const client = createZabbix(
		{
			url: String(values.url ?? ''),
			key: String(values.key ?? ''),
			insecure: values.insecure === true
		},
		jsonClient(request)
	);
	try {
		const { count } = await client.probe();
		const suffix =
			count === 0
				? 'aucun problème en cours'
				: count === 1
					? '1 problème en cours'
					: `${count} problèmes en cours`;
		return {
			ok: true,
			message: `connecté en ${Date.now() - started} ms · ${suffix}`
		};
	} catch (error) {
		const message = error instanceof Error ? error.message : '';
		if (/HTTP 404/.test(message)) {
			return {
				ok: false,
				message: "api_jsonrpc.php introuvable à cette adresse (ce n'est pas Zabbix)"
			};
		}
		return { ok: false, message: message.startsWith('Zabbix :') ? message : readError(error) };
	}
}
