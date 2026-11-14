import { request } from './http.server.js';
import { jellyfinHeaders } from './jellyfin.js';
import { splitLogin } from './json.js';
import { readNut } from './nut.server.js';
import { probeSsh } from '#lib/terminal/ssh.server.js';

const PROBE_TIMEOUT_MS = 6000;

/**
 * La requête la plus légère qui prouve qu'une source répond et accepte ses identifiants.
 * @type {Record<string, (v: Record<string, any>) => { url: string, method?: string, headers?: Record<string, string>, body?: string, insecure?: boolean }>}
 */
const PROBES = {
	proxmox: (v) => ({
		url: `${v.url}/api2/json/version`,
		headers: { Authorization: `PVEAPIToken=${v.token}` },
		insecure: v.insecure === true
	}),
	// La requête GraphQL la plus légère : le nom de la machine.
	unraid: (v) => ({
		url: `${v.url}/graphql`,
		method: 'POST',
		headers: { 'Content-Type': 'application/json', 'x-api-key': v.key },
		body: JSON.stringify({ query: '{ info { os { hostname } } }' }),
		insecure: v.insecure === true
	}),
	portainer: (v) => ({
		url: `${v.url}/api/endpoints`,
		headers: { 'X-API-Key': v.key },
		insecure: v.insecure === true
	}),
	sensors: (v) => ({ url: v.url }),
	caddy: (v) => ({ url: v.url }),
	frigate: (v) => ({ url: `${v.url}/api/version` }),
	sonarr: (v) => ({ url: `${v.url}/api/v3/system/status`, headers: { 'X-Api-Key': v.key } }),
	radarr: (v) => ({ url: `${v.url}/api/v3/system/status`, headers: { 'X-Api-Key': v.key } }),
	overseerr: (v) => ({ url: `${v.url}/api/v1/request/count`, headers: { 'X-Api-Key': v.key } }),
	audiobookshelf: (v) => ({
		url: `${v.url}/api/libraries`,
		headers: { Authorization: `Bearer ${v.key}` }
	}),
	jellyfin: (v) => ({ url: `${v.url}/System/Info`, headers: jellyfinHeaders(v.key) }),
	tautulli: (v) => ({
		url: `${v.url}/api/v2?apikey=${encodeURIComponent(v.key)}&cmd=get_server_info`
	}),
	qbittorrent: (v) => {
		const { user, password } = splitLogin(v.login);
		return {
			url: `${v.url}/api/v2/auth/login`,
			method: 'POST',
			headers: { 'Content-Type': 'application/x-www-form-urlencoded', Referer: v.url },
			body: new URLSearchParams({ username: user, password }).toString()
		};
	},
	adguard: (v) => {
		const { user, password } = splitLogin(v.login);
		const basic = Buffer.from(`${user}:${password}`).toString('base64');
		return { url: `${v.url}/control/status`, headers: { Authorization: `Basic ${basic}` } };
	},
	// La connexion elle-même : Pi-hole répond 401 à un mauvais mot de passe d'application.
	pihole: (v) => ({
		url: `${v.url}/api/auth`,
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ password: v.key })
	}),
	cloudflare: (v) => ({
		url: `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(v.account)}/cfd_tunnel/${encodeURIComponent(v.tunnel)}`,
		headers: { Authorization: `Bearer ${v.key}` }
	})
};

/**
 * Traduit une réponse. Le corps n'est jamais renvoyé tel quel : il pourrait contenir n'importe quoi.
 * @param {string} id
 * @param {{ status: number, body: string, ms: number }} response
 * @returns {{ ok: boolean, message: string }}
 */
export function readProbe(id, { status, body, ms }) {
	if (status === 401 || status === 403) return { ok: false, message: 'identifiants refusés' };
	if (status === 404) return { ok: false, message: "ce service n'est pas à cette adresse" };
	if (status >= 300 && status < 400) {
		return { ok: false, message: `redirection (${status}) : vérifie l'adresse` };
	}
	if (status < 200 || status >= 300) return { ok: false, message: `réponse ${status}` };
	// qBittorrent répond 200 même à un mauvais mot de passe.
	if (id === 'qbittorrent' && !body.trim().startsWith('Ok')) {
		return { ok: false, message: 'identifiants refusés' };
	}
	// GraphQL répond 200 même quand il refuse : le refus est dans `errors`.
	if (id === 'unraid') {
		let answer;
		try {
			answer = JSON.parse(body);
		} catch {
			return { ok: false, message: "ce n'est pas l'API d'Unraid à cette adresse" };
		}
		if (answer?.errors?.length) return { ok: false, message: 'clé refusée ou API indisponible' };
		if (!answer?.data?.info)
			return { ok: false, message: "ce n'est pas l'API d'Unraid à cette adresse" };
	}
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
	if (error?.message === 'délai dépassé') return 'pas de réponse à temps';
	return 'connexion impossible';
}

/**
 * Le test de Pi-hole ouvre une session : on la referme aussitôt, pour ne pas occuper une de ses places.
 * @param {string} base
 * @param {string} body
 */
async function closePiholeSession(base, body) {
	let sid;
	try {
		sid = JSON.parse(body)?.session?.sid;
	} catch {
		return;
	}
	if (typeof sid !== 'string') return;
	await request(`${base}/api/auth`, {
		method: 'DELETE',
		headers: { 'X-FTL-SID': sid },
		timeoutMs: PROBE_TIMEOUT_MS
	}).catch(() => {});
}

/**
 * NUT ne parle pas HTTP : le test lit la liste des onduleurs, puis les variables de celui qui est nommé.
 * @param {Record<string, unknown>} values
 * @returns {Promise<{ ok: boolean, message: string }>}
 */
async function probeNut(values) {
	const started = Date.now();
	try {
		const upses = await readNut(
			String(values.host ?? ''),
			values.ups ? String(values.ups) : undefined
		);
		if (!upses.length)
			return { ok: false, message: 'serveur NUT joint, mais aucun onduleur déclaré' };
		const names = upses.map((ups) => ups.name).join(', ');
		return { ok: true, message: `connecté en ${Date.now() - started} ms · ${names}` };
	} catch (error) {
		const code = /** @type {any} */ (error)?.code;
		if (code === 'UNKNOWN-UPS') return { ok: false, message: 'aucun onduleur à ce nom (upsc -l)' };
		if (code === 'ACCESS-DENIED')
			return { ok: false, message: 'le serveur NUT refuse cette adresse' };
		if (/** @type {any} */ (error)?.message === 'adresse invalide') {
			return { ok: false, message: 'adresse invalide : hôte, ou hôte:port' };
		}
		return { ok: false, message: readProbeError(error) };
	}
}

/**
 * @param {string} id
 * @param {Record<string, unknown>} values Valeurs réelles, secrets compris.
 * @returns {Promise<{ ok: boolean, message: string, suggest?: { field: string, value: string, label: string } }>}
 */
export async function probeSource(id, values) {
	if (id === 'nut') return probeNut(values);
	if (id === 'ssh') return probeSsh(/** @type {any} */ (values));
	const build = PROBES[id];
	if (!build) return { ok: false, message: 'source inconnue' };
	try {
		const { url, ...options } = build(values);
		if (!/^https?:\/\//.test(url)) return { ok: false, message: 'adresse invalide' };
		const response = await request(url, { ...options, timeoutMs: PROBE_TIMEOUT_MS });
		if (id === 'pihole') await closePiholeSession(String(values.url), response.body);
		return readProbe(id, response);
	} catch (error) {
		return { ok: false, message: readProbeError(error) };
	}
}
