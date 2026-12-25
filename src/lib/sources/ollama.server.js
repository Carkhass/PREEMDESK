import { request } from '#lib/providers/http.server.js';

/**
 * Teste Ollama (`/api/ps` ou `/api/tags`) ou Open WebUI (`/api/models`).
 * @param {Record<string, unknown>} values
 * @param {(error: unknown) => string} readError
 */
export async function probe(values, readError) {
	const base = String(values.url ?? '').replace(/\/+$/, '');
	const insecure = Boolean(values.insecure);
	/** @type {Record<string, string>} */
	const headers = values.key ? { Authorization: `Bearer ${String(values.key)}` } : {};

	for (const path of ['/api/ps', '/api/tags', '/ollama/api/ps', '/api/models']) {
		try {
			const res = await request(`${base}${path}`, { headers, insecure, timeoutMs: 3500 });
			if (res.status >= 200 && res.status < 300) {
				const body = JSON.parse(res.body);
				const running = Array.isArray(body?.models)
					? body.models.length
					: Array.isArray(body?.data)
						? body.data.length
						: 0;
				return { ok: true, message: `IA locale jointe (${path}, ${running} modèle(s)).` };
			}
			if (res.status === 401 || res.status === 403) {
				return { ok: false, message: `refusé (${res.status} : jeton Bearer requis)` };
			}
		} catch {
			// Essaie la route suivante.
		}
	}
	try {
		const res = await request(base, { headers, insecure, timeoutMs: 3500 });
		return { ok: false, message: `réponse HTTP ${res.status}` };
	} catch (error) {
		return { ok: false, message: readError(error) };
	}
}
