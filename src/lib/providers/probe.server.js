import { request } from './http.server.js';
import { sourceById } from '#lib/sources/index.js';
import { SERVER_PARTS } from '#lib/sources/index.server.js';

const PROBE_TIMEOUT_MS = 6000;

/**
 * Traduit une réponse. Le corps n'est jamais renvoyé tel quel : il pourrait contenir n'importe quoi.
 * @param {string} id
 * @param {{ status: number, body: string, ms: number }} response
 * @returns {{ ok: boolean, message: string }}
 */
export function readProbe(id, { status, body, ms }) {
	// Une fiche qui sait lire les erreurs de son service le dit mieux que le code seul.
	const said = status >= 400 ? sourceById(id)?.refusal?.(status, body) : null;
	if (said) return { ok: false, message: said };
	if (status === 401 || status === 403) return { ok: false, message: 'identifiants refusés' };
	if (status === 404) return { ok: false, message: "ce service n'est pas à cette adresse" };
	if (status >= 300 && status < 400) {
		return { ok: false, message: `redirection (${status}) : vérifie l'adresse` };
	}
	if (status < 200 || status >= 300) return { ok: false, message: `réponse ${status}` };
	// Certaines répondent 200 à un refus (qBittorrent, GraphQL d'Unraid) : leur fiche le lit.
	const refused = sourceById(id)?.accept?.(body);
	if (refused) return refused;
	return { ok: true, message: `connecté en ${ms} ms` };
}

/**
 * @param {any} error
 * @returns {string}
 */
export function readProbeError(error) {
	const code = error?.code ?? error?.cause?.code;
	if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return 'adresse introuvable';
	if (code === 'ECONNREFUSED') return 'connexion refusée';
	if (code === 'ERR_INVALID_URL') return 'adresse invalide';
	if (code === 'ERR_INVALID_CHAR' || code === 'ERR_HTTP_INVALID_HEADER_VALUE') {
		return 'valeur invalide';
	}
	if (String(code ?? '').includes('CERT') || code === 'DEPTH_ZERO_SELF_SIGNED_CERT') {
		return 'certificat refusé';
	}
	if (code === 'ETIMEDOUT') return 'pas de réponse à temps';
	if (code === 'ETOOBIG') return 'réponse trop lourde';
	return 'connexion impossible';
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
	if (!build) return { ok: false, message: 'source inconnue' };
	try {
		const { url, ...options } = build(values);
		if (!/^https?:\/\//.test(url)) return { ok: false, message: 'adresse invalide' };
		const response = await request(url, { timeoutMs: PROBE_TIMEOUT_MS, ...options });
		await server?.afterProbe?.(values, response.body, PROBE_TIMEOUT_MS);
		return readProbe(id, response);
	} catch (error) {
		return { ok: false, message: readProbeError(error) };
	}
}
