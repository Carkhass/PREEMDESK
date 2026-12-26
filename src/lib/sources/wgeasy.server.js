import { t } from '#lib/i18n/t.js';
import { request } from '#lib/providers/http.server.js';

/**
 * Ouvre une session wg-easy (`POST /api/session` avec `{ password }`) et renvoie l'en-tête `Cookie`.
 * @param {string} base
 * @param {string} password
 * @param {boolean} insecure
 * @returns {Promise<Record<string, string>>}
 */
export async function wgeasyHeaders(base, password, insecure) {
	const login = await request(`${base}/api/session`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ password }),
		insecure,
		timeoutMs: 4000
	}).catch(() => null);
	if (login && login.status >= 200 && login.status < 300) {
		const rawCookie = login.headers?.['set-cookie'];
		const first = Array.isArray(rawCookie) ? rawCookie[0] : rawCookie;
		if (first) {
			const sid = String(first).split(';')[0];
			if (sid) return { Cookie: sid };
		}
	}
	return { Authorization: `Bearer ${password}` };
}

/**
 * Teste wg-easy (`/api/wireguard/client`).
 * @param {Record<string, unknown>} values
 * @param {(error: unknown) => string} readError
 */
export async function probe(values, readError) {
	const base = String(values.url ?? '').replace(/\/+$/, '');
	const insecure = Boolean(values.insecure);
	const secret = String(values.key ?? '');
	try {
		const headers = await wgeasyHeaders(base, secret, insecure);
		const res = await request(`${base}/api/wireguard/client`, {
			headers,
			insecure,
			timeoutMs: 4000
		});
		if (res.status === 200) {
			const clients = JSON.parse(res.body);
			const n = Array.isArray(clients) ? clients.length : 0;
			return { ok: true, message: t('wg-easy connecté ({n} client(s) WireGuard).', { n }) };
		}
		if (res.status === 401 || res.status === 403) {
			return { ok: false, message: t('refusé par wg-easy (mot de passe invalide)') };
		}
		return { ok: false, message: t('réponse HTTP {status}', { status: res.status }) };
	} catch (error) {
		return { ok: false, message: readError(error) };
	}
}
