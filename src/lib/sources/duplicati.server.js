import { t } from '#lib/i18n/t.js';
import { request } from '#lib/providers/http.server.js';

/**
 * Authentifie Duplicati 2.x (`/api/v1/auth/login`) pour obtenir un jeton Bearer ou utilise le jeton direct.
 * @param {string} base
 * @param {string} secret
 * @param {boolean} insecure
 */
export async function duplicatiHeaders(base, secret, insecure) {
	if (secret.split('.').length === 3) {
		return { Authorization: `Bearer ${secret}` };
	}
	const login = await request(`${base}/api/v1/auth/login`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ Password: secret }),
		insecure,
		timeoutMs: 4000
	}).catch(() => null);
	if (login && login.status === 200) {
		try {
			const parsed = JSON.parse(login.body);
			if (parsed?.AccessToken) return { Authorization: `Bearer ${parsed.AccessToken}` };
		} catch {
			// Repli sur jeton brut.
		}
	}
	return { Authorization: `Bearer ${secret}` };
}

/**
 * Teste la connexion à Duplicati.
 * @param {Record<string, unknown>} values
 * @param {(error: unknown) => string} readError
 */
export async function probe(values, readError) {
	const base = String(values.url ?? '').replace(/\/+$/, '');
	const insecure = Boolean(values.insecure);
	const secret = String(values.key ?? '');
	try {
		const headers = await duplicatiHeaders(base, secret, insecure);
		const res = await request(`${base}/api/v1/backups`, { headers, insecure, timeoutMs: 4000 });
		if (res.status === 200) {
			const list = JSON.parse(res.body);
			const n = Array.isArray(list) ? list.length : 0;
			return { ok: true, message: t('Duplicati connecté ({n} jeu(x) de sauvegarde).', { n }) };
		}
		if (res.status === 401 || res.status === 403) {
			return { ok: false, message: t('refusé par Duplicati (mot de passe ou jeton invalide)') };
		}
		return { ok: false, message: t('réponse HTTP {status}', { status: res.status }) };
	} catch (error) {
		return { ok: false, message: readError(error) };
	}
}
