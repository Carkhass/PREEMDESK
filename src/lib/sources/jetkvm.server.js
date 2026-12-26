import { t } from '#lib/i18n/t.js';
import { request } from '#lib/providers/http.server.js';

/**
 * Teste un JetKVM (`/device/status`, `/api/device/status`) ou NanoKVM (`/api/vm/info`).
 * @param {Record<string, unknown>} values
 * @param {(error: unknown) => string} readError
 */
export async function probe(values, readError) {
	const base = String(values.url ?? '').replace(/\/+$/, '');
	const insecure = Boolean(values.insecure);
	/** @type {Record<string, string>} */
	const headers = values.key ? { Authorization: `Bearer ${String(values.key)}` } : {};

	for (const path of ['/api/device/status', '/device/status', '/api/vm/info']) {
		try {
			const res = await request(`${base}${path}`, { headers, insecure, timeoutMs: 3500 });
			if (res.status === 200) {
				const body = JSON.parse(res.body);
				if (body && typeof body === 'object') {
					return { ok: true, message: t('KVM joint ({path}).', { path }) };
				}
			}
			if (res.status === 401 || res.status === 403) {
				return {
					ok: false,
					message: t('refusé par le KVM ({status} : jeton requis ou invalide)', {
						status: res.status
					})
				};
			}
		} catch {
			// Essaie le chemin suivant.
		}
	}

	try {
		const res = await request(base, { headers, insecure, timeoutMs: 3500 });
		if (res.status >= 200 && res.status < 400) {
			return { ok: true, message: t('Interface KVM joignable (ouverture console prête).') };
		}
		return { ok: false, message: t('réponse HTTP {status}', { status: res.status }) };
	} catch (error) {
		return { ok: false, message: readError(error) };
	}
}
