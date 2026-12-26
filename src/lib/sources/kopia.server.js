import { t } from '#lib/i18n/t.js';
import { request } from '#lib/providers/http.server.js';
import { basicAuthFrom } from './common.js';

/**
 * Ouvre une session Kopia Server (`GET /` avec Basic Auth) et récupère les cookies + jeton CSRF
 * requis par `/api/v1/sources` depuis Kopia 0.17+ / 0.23+.
 * @param {string} base
 * @param {string} login
 * @param {boolean} insecure
 * @returns {Promise<Record<string, string>>}
 */
export async function kopiaHeaders(base, login, insecure) {
	const auth = basicAuthFrom(login);
	/** @type {Record<string, string>} */
	const baseHeaders = { Authorization: auth };
	const landing = await request(`${base}/`, {
		headers: baseHeaders,
		insecure,
		timeoutMs: 4000
	}).catch(() => null);
	if (!landing || landing.status >= 400) return baseHeaders;

	const rawSetCookie = landing.headers?.['set-cookie'];
	const cookieList = Array.isArray(rawSetCookie)
		? rawSetCookie
		: rawSetCookie
			? [rawSetCookie]
			: [];
	const cookies = cookieList
		.map((c) => String(c).split(';')[0].trim())
		.filter(Boolean)
		.join('; ');

	const csrfMatch = /kopia-csrf-token["']\s+content=["']([^"']+)["']/i.exec(landing.body ?? '');
	const csrf = csrfMatch?.[1] ?? '';

	return {
		...baseHeaders,
		...(cookies ? { Cookie: cookies } : {}),
		...(csrf ? { 'X-Kopia-Csrf-Token': csrf } : {})
	};
}

/**
 * Teste la connexion à Kopia Server avec session + jeton CSRF.
 * @param {Record<string, unknown>} values
 * @param {(error: unknown) => string} readError
 */
export async function probe(values, readError) {
	const base = String(values.url ?? '').replace(/\/+$/, '');
	const insecure = Boolean(values.insecure);
	const login = String(values.login ?? '');
	try {
		const headers = await kopiaHeaders(base, login, insecure);
		const res = await request(`${base}/api/v1/sources`, { headers, insecure, timeoutMs: 4500 });
		if (res.status === 200) {
			const data = JSON.parse(res.body);
			const n = Array.isArray(data?.sources) ? data.sources.length : 0;
			return { ok: true, message: t('Kopia Server connecté ({n} source(s)).', { n }) };
		}
		if (res.status === 401 || res.status === 403) {
			return { ok: false, message: t('refusé par Kopia ({status})', { status: res.status }) };
		}
		return { ok: false, message: t('réponse HTTP {status}', { status: res.status }) };
	} catch (error) {
		return { ok: false, message: readError(error) };
	}
}
