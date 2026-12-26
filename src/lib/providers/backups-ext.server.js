import { t } from '#lib/i18n/t.js';
import { basicAuthFrom } from '#lib/sources/common.js';
import { duplicatiHeaders } from '#lib/sources/duplicati.server.js';
import { kopiaHeaders } from '#lib/sources/kopia.server.js';
import { request } from './http.server.js';
import { mapBackrest, mapBorgmatic, mapDuplicati, mapKopia } from './backups-ext.js';

/**
 * Lit une source de sauvegarde hors Proxmox (`backrest`, `kopia`, `borgmatic`, `duplicati`).
 * @param {import('#lib/config/instances.js').Instance} inst
 * @param {(url: string, options?: any) => Promise<any>} json
 * @param {number} [maxDays]
 */
export async function readExternalBackup(inst, json, maxDays) {
	const cfg = inst.config ?? {};
	const base = String(cfg.url ?? '').replace(/\/+$/, '');
	const insecure = Boolean(cfg.insecure);

	if (inst.kind === 'backrest') {
		const auth = cfg.login ? basicAuthFrom(String(cfg.login)) : undefined;
		const headers = {
			'Content-Type': 'application/json',
			...(auth ? { Authorization: auth } : {})
		};
		for (const path of ['/v1.Backrest/GetSummaryDashboard', '/v1.Backrest/GetOperationEvents']) {
			const res = await request(`${base}${path}`, {
				method: 'POST',
				headers,
				body: '{}',
				insecure,
				timeoutMs: 5000
			}).catch(() => null);
			if (res && res.status >= 200 && res.status < 300) {
				const parsed = JSON.parse(res.body);
				return mapBackrest(parsed, inst.name, { maxDays });
			}
		}
		throw new Error(t('{name} : Backrest injoignable', { name: inst.name }));
	}

	if (inst.kind === 'kopia') {
		const headers = await kopiaHeaders(base, String(cfg.login ?? ''), insecure);
		const data = await json(`${base}/api/v1/sources`, {
			headers,
			insecure,
			label: inst.name
		});
		return mapKopia(data, inst.name, { maxDays });
	}

	if (inst.kind === 'borgmatic') {
		/** @type {Record<string, string>} */
		const headers = cfg.key ? { Authorization: `Bearer ${String(cfg.key)}` } : {};
		const res = await request(base, { headers, insecure, timeoutMs: 5000 });
		if (res.status >= 400)
			throw new Error(t('{name} : {message}', { name: inst.name, message: `HTTP ${res.status}` }));
		return mapBorgmatic(res.body, inst.name, { maxDays });
	}

	// Duplicati
	const headers = await duplicatiHeaders(base, String(cfg.key ?? ''), insecure);
	const data = await json(`${base}/api/v1/backups`, { headers, insecure, label: inst.name });
	return mapDuplicati(data, inst.name, { maxDays });
}
