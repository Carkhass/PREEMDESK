import { t } from '#lib/i18n/t.js';
import { request } from '#lib/providers/http.server.js';
import { siloHeaders } from '#lib/providers/silo.js';

const TIMEOUT_MS = 6000;
/** La version d'API que lit `src/lib/providers/silo.js`. */
const API_MAJOR = 2;

/** @param {string} body */
function parse(body) {
	try {
		return JSON.parse(body);
	} catch {
		return null;
	}
}

/**
 * Teste Silo en deux temps : son identité sans la clé (`/health` répond 200 avec une page web, il ne prouve
 * rien), puis les lectures avec elle.
 * @param {Record<string, unknown>} values
 * @param {(error: unknown) => string} readError
 */
export async function probe(values, readError) {
	const base = String(values.url ?? '').replace(/\/+$/, '');
	/** @param {string} message */
	const refused = (message) => ({ ok: false, message });
	try {
		const info = await request(`${base}/api/v2/system/info`, { timeoutMs: TIMEOUT_MS });
		if (info.status >= 300 && info.status < 400)
			return refused(t('redirection ({status}) : vérifie l’adresse', { status: info.status }));
		if (info.status >= 500) return refused(t('réponse {status}', { status: info.status }));
		const identity = parse(info.body);
		if (info.status !== 200 || !identity?.server_version || identity.api_major == null)
			return refused(t("ce n'est pas un serveur Silo à cette adresse"));
		if (identity.api_major !== API_MAJOR)
			return refused(
				t("version d'API de Silo non gérée ({found}, attendu {expected})", {
					found: String(identity.api_major).slice(0, 20),
					expected: API_MAJOR
				})
			);

		const { status, body, ms } = await request(`${base}/api/v2/admin/sessions?limit=1`, {
			headers: siloHeaders(String(values.key ?? '')),
			timeoutMs: TIMEOUT_MS
		});
		if (status === 401) return refused(t("clé d'API absente, fausse ou révoquée"));
		if (status === 403)
			return refused(t("droit manquant : la clé d'API doit avoir admin:monitor:read"));
		if (status !== 200) return refused(t('réponse {status}', { status }));
		if (!Array.isArray(parse(body)?.items)) return refused(t('réponse de Silo illisible'));
		return { ok: true, message: t('connecté en {ms} ms', { ms }) };
	} catch (error) {
		return refused(readError(error));
	}
}
