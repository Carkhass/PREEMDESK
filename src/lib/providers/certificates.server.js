import { mapRdapDomain } from './certificates.js';

const RDAP_TTL_MS = 6 * 3600 * 1000;
/** @type {Map<string, { at: number, item: ReturnType<typeof mapRdapDomain> }>} */
const cache = new Map();

/**
 * Suit jusqu'à 4 redirections HTTP (`rdap.org` redirige en 302 vers le registre du TLD).
 * @param {string} domain
 * @param {typeof import('./http.server.js').request} request
 */
async function fetchRdap(domain, request) {
	let url = `https://rdap.org/domain/${encodeURIComponent(domain)}`;
	for (let hop = 0; hop < 4; hop++) {
		const res = await request(url, {
			headers: {
				Accept: 'application/rdap+json, application/json',
				'User-Agent': 'preemdesk'
			},
			timeoutMs: 5000
		});
		if (res.status >= 300 && res.status < 400 && res.headers?.location) {
			const next = new URL(String(res.headers.location), url);
			if (next.protocol !== 'https:') return null;
			url = next.toString();
			continue;
		}
		return res.status === 200 ? JSON.parse(res.body) : null;
	}
	return null;
}

/**
 * Interroge RDAP (`rdap.org/domain/<domaine>`) pour la date d'expiration et le bureau d'enregistrement.
 * Mis en cache 6h par nom de domaine pour rester léger.
 * @param {string[]} domains
 * @param {typeof import('./http.server.js').request} request
 */
export async function domainsOf(domains, request) {
	const list = [
		...new Set((domains ?? []).map((d) => String(d).trim().toLowerCase()).filter(Boolean))
	].slice(0, 20);
	if (!list.length) return [];
	const now = Date.now();
	const out = await Promise.all(
		list.map(async (domain) => {
			const hit = cache.get(domain);
			if (hit && now - hit.at < RDAP_TTL_MS) return hit.item;
			try {
				const body = await fetchRdap(domain, request);
				const item = mapRdapDomain(domain, body, now);
				if (body) cache.set(domain, { at: now, item });
				return item;
			} catch {
				return mapRdapDomain(domain, null, now);
			}
		})
	);
	return out;
}
