/**
 * Pi-hole 6 : état du blocage et chiffres de la journée, dans la forme commune des filtres DNS.
 * On s'identifie avec un mot de passe d'application (`POST /api/auth`), puis l'identifiant de session
 * passe dans l'en-tête `X-FTL-SID`. Pi-hole limite le nombre de sessions ouvertes : une seule, partagée
 * par tout le processus (`sessions.js`), qu'on ne rouvre que si elle est refusée.
 */
import { t } from '#lib/i18n/t.js';
import { sharedSession } from './sessions.js';
import { unreachable } from './json.js';

/**
 * @param {any} summary `/api/stats/summary`
 * @param {any} blocking `/api/dns/blocking`
 * @param {any} version `/api/info/version`
 * @returns {import('./network.js').DnsFilter}
 */
export function mapPihole(summary, blocking, version) {
	const queries = summary?.queries ?? {};
	const core = version?.version?.core?.local?.version ?? version?.version?.ftl?.local?.version;
	return {
		name: 'Pi-hole',
		source: 'pihole',
		reachable: Boolean(summary || blocking),
		version: typeof core === 'string' ? core : null,
		running: Boolean(summary || blocking),
		protection: typeof blocking?.blocking === 'string' ? blocking.blocking === 'enabled' : null,
		queries: typeof queries.total === 'number' ? queries.total : null,
		blocked: typeof queries.blocked === 'number' ? queries.blocked : null,
		// Pi-hole ne donne pas de temps de réponse moyen dans son résumé.
		latencyMs: null
	};
}

/**
 * @param {{ url: string, key?: string }} config `key` : le mot de passe d'application.
 * @param {typeof import('./http.server.js').request} request
 */
export function createPihole(config, request) {
	/** L'identifiant de session ; `null` : Pi-hole n'a pas de mot de passe. */
	const session = sharedSession(`pihole|${config.url}|${config.key ?? ''}`, async () => {
		const { status, body } = await request(`${config.url}/api/auth`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ password: config.key ?? '' }),
			timeoutMs: 5000
		});
		if (status !== 200)
			throw new Error(t('Pi-hole a refusé la connexion (HTTP {status})', { status }));
		const answer = JSON.parse(body)?.session ?? {};
		if (!answer.valid) throw new Error(t('Pi-hole a refusé la connexion'));
		return /** @type {string | null} */ (answer.sid ?? null);
	});

	/** @param {string} path */
	async function get(path, retry = true) {
		const sid = await session.get();
		const { status, body } = await request(`${config.url}${path}`, {
			headers: sid ? { 'X-FTL-SID': sid } : {},
			timeoutMs: 5000
		}).catch((error) => {
			throw new Error(unreachable('Pi-hole', error));
		});
		// Session expirée ou fermée : une seule reconnexion, pour ne pas en ouvrir à la chaîne.
		if (status === 401 && retry) {
			await session.expire(sid);
			return get(path, false);
		}
		if (status !== 200) throw new Error(t('Pi-hole a répondu HTTP {status}', { status }));
		return JSON.parse(body);
	}

	/** @template T @param {() => Promise<T>} load */
	const safe = async (load) => {
		try {
			return await load();
		} catch {
			return undefined;
		}
	};

	return async () => {
		const summary = await safe(() => get('/api/stats/summary'));
		const [blocking, version] = await Promise.all([
			safe(() => get('/api/dns/blocking')),
			safe(() => get('/api/info/version'))
		]);
		return mapPihole(summary, blocking, version);
	};
}
