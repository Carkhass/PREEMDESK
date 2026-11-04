const LINE = /^([a-zA-Z_:][\w:]*)(?:\{(.*)\})?\s+(\S+)/;
const LABEL = /([a-zA-Z_]\w*)="((?:[^"\\]|\\.)*)"/g;
/** Sites hors liste de Caddy : on y trouve surtout nos propres relevés de métriques. */
const CATCH_ALL = '_other';
const BYTES = new Set(['caddy_http_response_size_bytes_sum', 'caddy_http_request_size_bytes_sum']);

/**
 * Lit les métriques Prometheus de Caddy. `total` reste nul sans l'option `per_host` : on ne saurait
 * pas séparer le trafic des sites de celui des relevés.
 * @param {string} text
 * @returns {{ hosts: Record<string, number>, total: number | null, upstreams: string[] }}
 *   Octets cumulés par site, et adresses `ip:port` des services derrière Caddy.
 */
export function parseCaddyMetrics(text) {
	/** @type {Record<string, number>} */
	const hosts = {};
	/** @type {Set<string>} */
	const upstreams = new Set();
	let perHost = false;

	for (const line of text.split('\n')) {
		if (!line.startsWith('caddy_')) continue;
		const match = LINE.exec(line);
		if (!match) continue;
		const [, name, rawLabels = '', rawValue] = match;
		if (name === 'caddy_reverse_proxy_upstreams_healthy') {
			const upstream = /upstream="([^"]+)"/.exec(rawLabels)?.[1];
			if (upstream) upstreams.add(upstream);
			continue;
		}
		if (!name.startsWith('caddy_http_')) continue;
		const labels = Object.fromEntries(
			[...rawLabels.matchAll(LABEL)].map(([, key, value]) => [key, value])
		);
		if (labels.host) perHost = true;
		if (!BYTES.has(name) || !labels.host || labels.host === CATCH_ALL) continue;
		const value = Number(rawValue);
		if (Number.isFinite(value)) hosts[labels.host] = (hosts[labels.host] ?? 0) + value;
	}
	return {
		hosts,
		total: perHost ? Object.values(hosts).reduce((sum, value) => sum + value, 0) : null,
		upstreams: [...upstreams]
	};
}

/**
 * Lecture du seul point de métriques : l'API d'administration de Caddy n'est jamais sollicitée.
 * @param {{ url: string }} options Adresse complète, par exemple `http://caddy:9180/metrics`.
 * @param {typeof import('./http.server.js').request} request
 */
export function createCaddy({ url }, request) {
	return async () => {
		const { status, body } = await request(url);
		if (status !== 200) throw new Error(`Caddy a répondu HTTP ${status}`);
		return parseCaddyMetrics(body);
	};
}
