import { mapRdapDomain } from './certificates.js';

const RDAP_TTL_MS = 6 * 3600 * 1000;
/** @type {Map<string, { at: number, item: ReturnType<typeof mapRdapDomain> }>} */
const cache = new Map();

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
				const res = await request(`https://rdap.org/domain/${encodeURIComponent(domain)}`, {
					headers: { Accept: 'application/rdap+json, application/json' },
					timeoutMs: 5000
				});
				if (res.status !== 200) return mapRdapDomain(domain, null, now);
				const item = mapRdapDomain(domain, JSON.parse(res.body), now);
				cache.set(domain, { at: now, item });
				return item;
			} catch {
				return mapRdapDomain(domain, null, now);
			}
		})
	);
	return out;
}
