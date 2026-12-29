import { t } from '#lib/i18n/t.js';
import { request } from './http.server.js';
import { sourceById } from '#lib/sources/index.js';
import { SERVER_PARTS } from '#lib/sources/index.server.js';

const PROBE_TIMEOUT_MS = 6000;

/**
 * Cible d'une redirection, débarrassée de sa query string et de son fragment (un service pourrait y
 * recopier un jeton) et bornée en longueur.
 * @param {string | string[] | undefined} location
 */
function safeLocation(location) {
	const raw = Array.isArray(location) ? location[0] : location;
	if (!raw) return '';
	const clean = String(raw).split(/[?#]/)[0].trim();
	return clean.length > 120 ? `${clean.slice(0, 119)}…` : clean;
}

/**
 * Traduit une réponse. Le corps n'est jamais renvoyé tel quel : il pourrait contenir n'importe quoi.
 * @param {string} id
 * @param {{ status: number, body: string, ms: number, headers?: Record<string, string | string[] | undefined> }} response
 * @returns {{ ok: boolean, message: string }}
 */
export function readProbe(id, { status, body, ms, headers }) {
	// Une fiche qui sait lire les erreurs de son service le dit mieux que le code seul.
	const said = status >= 400 ? sourceById(id)?.refusal?.(status, body) : null;
	if (said) return { ok: false, message: said };
	if (status === 401 || status === 403) return { ok: false, message: t('identifiants refusés') };
	if (status === 404) return { ok: false, message: t("ce service n'est pas à cette adresse") };
	if (status >= 300 && status < 400) {
		const target = safeLocation(headers?.location);
		return {
			ok: false,
			message: target
				? t('redirection ({status}) vers {target}', { status, target })
				: t('redirection ({status}) : vérifie l’adresse', { status })
		};
	}
	if (status < 200 || status >= 300)
		return { ok: false, message: t('réponse {status}', { status }) };
	// Certaines répondent 200 à un refus (qBittorrent, GraphQL d'Unraid) : leur fiche le lit.
	const refused = sourceById(id)?.accept?.(body, status);
	if (refused) return refused;
	return { ok: true, message: t('connecté en {ms} ms', { ms }) };
}

/**
 * @param {any} error
 * @returns {string}
 */
export function readProbeError(error) {
	const code = error?.code ?? error?.cause?.code;
	if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return t('adresse introuvable');
	if (code === 'ECONNREFUSED') return t('connexion refusée');
	if (code === 'ERR_INVALID_URL') return t('adresse invalide');
	if (code === 'ERR_INVALID_CHAR' || code === 'ERR_HTTP_INVALID_HEADER_VALUE') {
		return t('valeur invalide');
	}
	if (String(code ?? '').includes('CERT') || code === 'DEPTH_ZERO_SELF_SIGNED_CERT') {
		return t('certificat refusé');
	}
	if (code === 'ETIMEDOUT') return t('pas de réponse à temps');
	if (code === 'ETOOBIG') return t('réponse trop lourde');
	return t('connexion impossible');
}

/**
 * @param {string} id
 * @param {Record<string, unknown>} values Valeurs réelles, secrets compris.
 * @returns {Promise<{ ok: boolean, message: string }>}
 */
export async function probeSource(id, values) {
	const server = SERVER_PARTS[id];
	if (server?.probe) return server.probe(values, readProbeError);
	const build = sourceById(id)?.probe;
	if (!build) return { ok: false, message: t('source inconnue') };
	try {
		const { url, ...options } = build(values);
		if (!/^https?:\/\//.test(url)) return { ok: false, message: t('adresse invalide') };
		const response = await request(url, { timeoutMs: PROBE_TIMEOUT_MS, ...options });
		await server?.afterProbe?.(values, response.body, PROBE_TIMEOUT_MS);
		return readProbe(id, response);
	} catch (error) {
		return { ok: false, message: readProbeError(error) };
	}
}

/**
 * Essaie une adresse HTTP(S) de tuile Services sans toucher à la config.
 * @param {string} url
 * @returns {Promise<{ ok: boolean, message: string }>}
 */
export async function probeUrl(url) {
	if (!/^https?:\/\//i.test(url)) return { ok: false, message: t('adresse invalide') };
	try {
		const { status, ms, headers } = await request(url, { timeoutMs: PROBE_TIMEOUT_MS });
		if (status >= 200 && status < 400) {
			return { ok: true, message: t('connecté en {ms} ms (HTTP {status})', { ms, status }) };
		}
		if (status === 401 || status === 403) {
			return {
				ok: true,
				message: t('joignable en {ms} ms (HTTP {status}, authentification requise)', {
					ms,
					status
				})
			};
		}
		const target = status >= 300 && status < 400 ? safeLocation(headers?.location) : '';
		return {
			ok: false,
			message: target
				? t('redirection ({status}) vers {target}', { status, target })
				: t('réponse {status}', { status })
		};
	} catch (error) {
		return { ok: false, message: readProbeError(error) };
	}
}
