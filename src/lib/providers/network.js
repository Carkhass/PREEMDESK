import { splitLogin } from './json.js';

/**
 * @param {{ tunnel?: any, tunnelConfig?: any, dns?: any, dnsStatus?: any, hasTunnel: boolean, hasDns: boolean }} data
 *   Une source en panne reste `undefined` et s'affiche en défaut.
 */
export function mapNetwork({ tunnel, tunnelConfig, dns, dnsStatus, hasTunnel, hasDns }) {
	/** @type {{ name: string, source: string, meta: string, ok: boolean }[]} */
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
				: 'injoignable',
			ok: healthy
		});
		checks.push({
			name: 'Connexions du tunnel',
			source: 'cloudflare',
			meta: tunnel ? String(tunnel.connections?.length ?? 0) : '—',
			ok: (tunnel?.connections?.length ?? 0) > 0
		});
	}
	if (hasDns) {
		checks.push({
			name: 'AdGuard',
			source: 'adguard',
			meta: dnsStatus ? dnsStatus.version : 'injoignable',
			ok: Boolean(dnsStatus?.running)
		});
		checks.push({
			name: 'Protection DNS',
			source: 'adguard',
			meta: dnsStatus ? (dnsStatus.protection_enabled ? 'active' : 'coupée') : '—',
			ok: Boolean(dnsStatus?.protection_enabled)
		});
	}

	const queries = dns?.num_dns_queries;
	const blocked = dns?.num_blocked_filtering;
	const stats = hasDns
		? [
				{
					label: 'dns 24h',
					value: typeof queries === 'number' ? queries.toLocaleString('fr-FR') : '—',
					color: 'var(--acc)'
				},
				{
					label: 'bloquées',
					value: queries ? `${((blocked / queries) * 100).toFixed(1)}%` : '—',
					color: 'var(--color-pink)'
				},
				{
					label: 'latence',
					value:
						typeof dns?.avg_processing_time === 'number'
							? `${Math.round(dns.avg_processing_time * 1000)} ms`
							: '—',
					color: 'var(--sec)'
				}
			]
		: [];

	const routes = tunnelConfig?.config?.ingress?.length;
	return {
		state: checks.every((check) => check.ok) ? 'secure' : 'dégradé',
		checks,
		stats,
		metrics: {
			'adguard.queries': stats[0] ? `${stats[0].value} req` : null,
			'adguard.blocked': stats[1] ? `${stats[1].value} bloquées` : null,
			'cloudflare.routes': routes ? `${routes - 1} routes` : null
		}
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
 */
export function createNetwork({ cloudflare, adguard }, json) {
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

	return async () => {
		const [tunnel, tunnelConfig, dns, dnsStatus] = await Promise.all([
			cloudflare ? safe(() => json(base, { headers: cfHeaders, label: 'Cloudflare' })) : undefined,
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
				: undefined
		]);
		return mapNetwork({
			tunnel: tunnel?.result,
			tunnelConfig: tunnelConfig?.result,
			dns,
			dnsStatus,
			hasTunnel: Boolean(cloudflare),
			hasDns: Boolean(adguard)
		});
	};
}
