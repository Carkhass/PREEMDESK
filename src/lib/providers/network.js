import { splitLogin } from './json.js';
import { createPihole } from './pihole.js';
import { createTechnitium } from './technitium.js';

/**
 * Un filtre DNS, quel qu'il soit (AdGuard, Pi-hole…), dans la forme que la carte réseau additionne.
 * Une valeur inconnue reste `null` et s'affiche « — ».
 * @typedef {{
 *   name: string,
 *   source: string,
 *   reachable: boolean,
 *   version: string | null,
 *   running: boolean,
 *   protection: boolean | null,
 *   queries: number | null,
 *   blocked: number | null,
 *   latencyMs: number | null
 * }} DnsFilter
 */

/**
 * AdGuard Home dans la forme commune.
 * @param {any} stats `/control/stats`
 * @param {any} status `/control/status`
 * @returns {DnsFilter}
 */
export function mapAdguard(stats, status) {
	/** @param {unknown} value */
	const count = (value) => (typeof value === 'number' ? value : null);
	return {
		name: 'AdGuard',
		source: 'adguard',
		reachable: Boolean(status),
		version: status?.version ?? null,
		running: Boolean(status?.running),
		protection: status ? Boolean(status.protection_enabled) : null,
		queries: count(stats?.num_dns_queries),
		blocked: count(stats?.num_blocked_filtering),
		latencyMs:
			typeof stats?.avg_processing_time === 'number'
				? Math.round(stats.avg_processing_time * 1000)
				: null
	};
}

/** Une API muette n'alerte qu'après ce temps sans réponse stable : rien ne dit que le tunnel est tombé. */
const MUTE_AFTER_MS = 5 * 60_000;
/** Puis elle ne se rétablit qu'après ce temps sans un accroc : une réponse isolée ne la lève pas. */
const MUTE_CLEAR_MS = 10 * 60_000;

/**
 * Le silence de l'API Cloudflare, jugé sur la durée, à chaque relevé.
 * @typedef {{ since: number, failedAt: number, active: boolean } | null} Mute `since` : début du silence ;
 *   `failedAt` : dernière requête sans réponse. `null` : tout va bien.
 * @param {Mute} state
 * @param {boolean} answered
 * @param {number} now Millisecondes.
 * @returns {Mute}
 */
export function nextMute(state, answered, now) {
	if (answered) return state?.active && now - state.failedAt < MUTE_CLEAR_MS ? state : null;
	const since = state?.since ?? now;
	return { since, failedAt: now, active: state?.active || now - since >= MUTE_AFTER_MS };
}

/**
 * @param {{
 *   tunnel?: any,
 *   tunnelConfig?: any,
 *   hasTunnel: boolean,
 *   mute?: boolean,
 *   filters?: DnsFilter[],
 *   dns?: any,
 *   dnsStatus?: any,
 *   hasDns?: boolean
 * }} data Une source en panne reste `undefined` et s'affiche en défaut. `dns` et `dnsStatus` : la
 *   forme d'avant, AdGuard seul. `mute` : l'API Cloudflare se tait depuis assez longtemps (`nextMute`).
 */
export function mapNetwork({
	tunnel,
	tunnelConfig,
	hasTunnel,
	mute = false,
	filters = [],
	dns,
	dnsStatus,
	hasDns
}) {
	const dnsFilters = filters.length || !hasDns ? filters : [mapAdguard(dns, dnsStatus)];
	/**
	 * `unknown` : la valeur ne se lit plus, sa source muette ; affichée sans être saine, sans alerte à
	 * elle. `mute` : l'API muette à nommer, en alerte simple (rien ne dit que le service est tombé).
	 */
	/** @type {{ name: string, source: string, meta: string, ok: boolean, unknown?: boolean, mute?: string }[]} */
	const checks = [];
	if (hasTunnel) {
		const rules = tunnelConfig?.config?.ingress;
		// La dernière règle du tunnel est le « tout le reste », pas une route.
		const routes = Array.isArray(rules) ? rules.length - 1 : null;
		const healthy = tunnel?.status === 'healthy';
		checks.push({
			name: 'Tunnel Cloudflare',
			source: 'cloudflare',
			meta: tunnel
				? `${tunnel.status}${routes === null ? '' : ` · ${routes} routes`}`
				: 'état inconnu',
			ok: healthy,
			unknown: !tunnel,
			mute: mute ? 'API Cloudflare' : undefined
		});
		checks.push({
			name: 'Connexions du tunnel',
			source: 'cloudflare',
			meta: tunnel ? String(tunnel.connections?.length ?? 0) : '—',
			ok: (tunnel?.connections?.length ?? 0) > 0,
			unknown: !tunnel
		});
	}
	for (const filter of dnsFilters) {
		checks.push({
			name: filter.name,
			source: filter.source,
			meta: filter.reachable ? (filter.version ?? 'en ligne') : 'injoignable',
			ok: filter.reachable && filter.running
		});
		checks.push({
			// Plusieurs filtres : chacun a sa ligne de protection, à son nom.
			name: dnsFilters.length > 1 ? `Protection ${filter.name}` : 'Protection DNS',
			source: filter.source,
			meta: filter.protection === null ? '—' : filter.protection ? 'active' : 'coupée',
			ok: filter.protection === true,
			unknown: filter.protection === null
		});
	}

	// Les filtres s'additionnent : chacun voit sa part des requêtes de la maison.
	/** @param {(filter: DnsFilter) => number | null} pick */
	const total = (pick) => {
		const known = /** @type {number[]} */ (
			dnsFilters.map(pick).filter((value) => typeof value === 'number')
		);
		return known.length ? known.reduce((sum, value) => sum + value, 0) : null;
	};
	const queries = total((filter) => filter.queries);
	const blocked = total((filter) => filter.blocked);
	const latencies = /** @type {number[]} */ (
		dnsFilters.map((filter) => filter.latencyMs).filter((value) => typeof value === 'number')
	);
	const latency = latencies.length
		? Math.round(latencies.reduce((sum, value) => sum + value, 0) / latencies.length)
		: null;
	/** @param {number | null} value */
	const formatCount = (value) => (value === null ? '—' : value.toLocaleString('fr-FR'));
	/** @param {number | null} part @param {number | null} whole */
	const share = (part, whole) =>
		part !== null && whole ? `${((part / whole) * 100).toFixed(1)}%` : '—';
	const stats = dnsFilters.length
		? [
				{ label: 'dns 24h', value: formatCount(queries), color: 'var(--acc)' },
				{ label: 'bloquées', value: share(blocked, queries), color: 'var(--color-pink)' },
				{
					label: 'latence',
					value: latency === null ? '—' : `${latency} ms`,
					color: 'var(--sec)'
				}
			]
		: [];

	/** @type {Record<string, string | null>} */
	const metrics = {
		'dns.queries': queries === null ? null : `${formatCount(queries)} req`,
		'dns.blocked': queries === null ? null : `${share(blocked, queries)} bloquées`
	};
	for (const filter of dnsFilters) {
		metrics[`${filter.source}.queries`] =
			filter.queries === null ? null : `${formatCount(filter.queries)} req`;
		metrics[`${filter.source}.blocked`] =
			filter.queries === null ? null : `${share(filter.blocked, filter.queries)} bloquées`;
	}
	const routes = tunnelConfig?.config?.ingress?.length;
	metrics['cloudflare.routes'] = routes ? `${routes - 1} routes` : null;
	// Un silence passager de l'API ne dégrade pas la carte : la ligne du tunnel le dit seule.
	const fine = checks.every(
		(check) => check.ok || (check.source === 'cloudflare' && check.unknown)
	);
	return {
		state: fine && !mute ? 'secure' : 'dégradé',
		checks,
		stats,
		metrics
	};
}

/**
 * Destinations des routes du tunnel, sans la dernière règle (« tout le reste »).
 * @param {{ account: string, tunnel: string, key: string }} cloudflare
 * @param {ReturnType<typeof import('./json.js').jsonClient>} json
 * @returns {Promise<string[]>}
 */
export async function tunnelRoutes({ account, tunnel, key }, json) {
	const { result } = await json(
		`https://api.cloudflare.com/client/v4/accounts/${account}/cfd_tunnel/${tunnel}/configurations`,
		{ headers: { Authorization: `Bearer ${key}` }, label: 'Cloudflare' }
	);
	const rules = result?.config?.ingress ?? [];
	return rules.slice(0, -1).map((/** @type {any} */ rule) => rule.service);
}

/**
 * @param {any} providers `providers` de la config
 * @param {ReturnType<typeof import('./json.js').jsonClient>} json
 * @param {typeof import('./http.server.js').request} request
 */
export function createNetwork({ cloudflare, adguard, pihole, technitium }, json, request) {
	/** @template T @param {() => Promise<T>} load */
	const safe = async (load) => {
		try {
			return await load();
		} catch {
			return undefined;
		}
	};
	const base = cloudflare
		? `https://api.cloudflare.com/client/v4/accounts/${cloudflare.account}/cfd_tunnel/${cloudflare.tunnel}`
		: '';
	const cfHeaders = { Authorization: `Bearer ${cloudflare?.key}` };
	const { user, password } = splitLogin(adguard?.login ?? '');
	const dnsHeaders = {
		Authorization: `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}`
	};

	const readPihole = pihole ? createPihole(pihole, request) : null;
	const readTechnitium = technitium ? createTechnitium(technitium, json) : null;
	/** @type {Mute} */
	let mute = null;

	return async () => {
		const [tunnel, tunnelConfig, dns, dnsStatus, piholeFilter, technitiumFilter] =
			await Promise.all([
				cloudflare
					? safe(() => json(base, { headers: cfHeaders, label: 'Cloudflare' }))
					: undefined,
				cloudflare
					? safe(() => json(`${base}/configurations`, { headers: cfHeaders, label: 'Cloudflare' }))
					: undefined,
				adguard
					? safe(() =>
							json(`${adguard.url}/control/stats`, { headers: dnsHeaders, label: 'AdGuard' })
						)
					: undefined,
				adguard
					? safe(() =>
							json(`${adguard.url}/control/status`, { headers: dnsHeaders, label: 'AdGuard' })
						)
					: undefined,
				readPihole ? readPihole() : undefined,
				readTechnitium ? readTechnitium() : undefined
			]);
		if (cloudflare) mute = nextMute(mute, Boolean(tunnel?.result), Date.now());
		return mapNetwork({
			tunnel: tunnel?.result,
			tunnelConfig: tunnelConfig?.result,
			hasTunnel: Boolean(cloudflare),
			mute: mute?.active,
			filters: [
				...(adguard ? [mapAdguard(dns, dnsStatus)] : []),
				...(piholeFilter ? [piholeFilter] : []),
				...(technitiumFilter ? [technitiumFilter] : [])
			]
		});
	};
}
