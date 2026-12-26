import { t } from '#lib/i18n/t.js';
import { request } from '#lib/providers/http.server.js';

/**
 * Teste MinIO (`/minio/health/cluster`, `/minio/v2/metrics/cluster`) ou Garage S3 (`/v1/status`, `/health`).
 * @param {Record<string, unknown>} values
 * @param {(error: unknown) => string} readError
 */
export async function probe(values, readError) {
	const base = String(values.url ?? '').replace(/\/+$/, '');
	const insecure = Boolean(values.insecure);
	/** @type {Record<string, string>} */
	const headers = values.key ? { Authorization: `Bearer ${String(values.key)}` } : {};

	for (const path of [
		'/minio/health/cluster',
		'/minio/v2/metrics/cluster',
		'/v1/status',
		'/health'
	]) {
		try {
			const res = await request(`${base}${path}`, { headers, insecure, timeoutMs: 3500 });
			if (res.status >= 200 && res.status < 300) {
				const kind = path.startsWith('/minio') ? 'MinIO' : 'Garage S3';
				return { ok: true, message: t('{kind} joignable ({path}).', { kind, path }) };
			}
			if (res.status === 401 || res.status === 403) {
				return {
					ok: false,
					message: t('refusé par S3 ({status} : jeton requis ou invalide)', { status: res.status })
				};
			}
		} catch {
			// Essaie l'endpoint suivant.
		}
	}
	try {
		const res = await request(base, { headers, insecure, timeoutMs: 3500 });
		return { ok: false, message: t('réponse HTTP {status}', { status: res.status }) };
	} catch (error) {
		return { ok: false, message: readError(error) };
	}
}
