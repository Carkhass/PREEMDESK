import { t } from '#lib/i18n/t.js';
import { basicAuth } from './common.js';
import { request } from '#lib/providers/http.server.js';

/**
 * Teste un module Shelly en Gen2/Gen3 (`/rpc/Shelly.GetStatus`), sinon en Gen1 (`/status`).
 * @param {Record<string, unknown>} values
 * @param {(error: unknown) => string} readError
 */
export async function probe(values, readError) {
	const base = String(values.url ?? '').replace(/\/+$/, '');
	/** @type {Record<string, string>} */
	const headers = values.key ? { Authorization: basicAuth('admin', String(values.key)) } : {};
	const insecure = Boolean(values.insecure);
	try {
		const rpc = await request(`${base}/rpc/Shelly.GetStatus`, {
			headers,
			insecure,
			timeoutMs: 4000
		});
		if (rpc.status === 200) {
			const data = JSON.parse(rpc.body);
			if (
				data &&
				typeof data === 'object' &&
				('sys' in data ||
					'wifi' in data ||
					'switch:0' in data ||
					'pm1:0' in data ||
					'em:0' in data ||
					'em1:0' in data)
			) {
				return { ok: true, message: t('Shelly Gen2/Gen3 prêt.') };
			}
		}
		const gen1 = await request(`${base}/status`, { headers, insecure, timeoutMs: 4000 });
		if (gen1.status === 200) {
			const data = JSON.parse(gen1.body);
			if (
				data &&
				typeof data === 'object' &&
				(Array.isArray(data.meters) || Array.isArray(data.emeters))
			) {
				return { ok: true, message: t('Shelly Gen1 prêt.') };
			}
		}
		if (rpc.status === 401 || gen1.status === 401) {
			return { ok: false, message: t('refusé par Shelly (401 : mot de passe requis ou invalide)') };
		}
		return { ok: false, message: t("ce n'est pas un appareil Shelly compatible à cette adresse") };
	} catch (error) {
		return { ok: false, message: readError(error) };
	}
}
