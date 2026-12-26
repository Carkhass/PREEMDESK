import { t } from '#lib/i18n/t.js';

const LINE = /^([a-zA-Z_:][\w:]*)(?:\{(.*)\})?\s+(\S+)/;
const LABEL = /([a-zA-Z_]\w*)="((?:[^"\\]|\\.)*)"/g;
/** Sites hors liste de Caddy : on y trouve surtout nos propres relevés de métriques. */
const CATCH_ALL = '_other';
const BYTES = new Set(['caddy_http_response_size_bytes_sum', 'caddy_http_request_size_bytes_sum']);
/** Ce que les clients envoient : le reste, ce sont les réponses, qui vont dans l'autre sens. */
const REQUEST_BYTES = 'caddy_http_request_size_bytes_sum';

/**
 * Lit les métriques Prometheus de Caddy. `total` reste nul sans l'option `per_host` : on ne saurait
 * pas séparer le trafic des sites de celui des relevés.
 * @param {string} text
 * @returns {{ hosts: Record<string, number>, requests: Record<string, number>, total: number | null, requestTotal: number | null, upstreams: string[] }}
 *   Octets cumulés par site (requêtes et réponses), ceux des seules requêtes, et adresses `ip:port` des
 *   services derrière Caddy.
 */
export function parseCaddyMetrics(text) {
	/** @type {Record<string, number>} */
	const hosts = {};
	/** @type {Record<string, number>} */
	const requests = {};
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
		if (!Number.isFinite(value)) continue;
		hosts[labels.host] = (hosts[labels.host] ?? 0) + value;
		if (name === REQUEST_BYTES) requests[labels.host] = (requests[labels.host] ?? 0) + value;
	}
	/** @param {Record<string, number>} bytes */
	const sum = (bytes) => Object.values(bytes).reduce((total, value) => total + value, 0);
	return {
		hosts,
		requests,
		total: perHost ? sum(hosts) : null,
		requestTotal: perHost ? sum(requests) : null,
		upstreams: [...upstreams]
	};
}

/**
 * Normalise un nom d'hôte de Caddyfile (`https://wiki.example.org:443` → `wiki.example.org`).
 * Écarte les jokers (`*.example.org`), ports nus (`:80`) et variables (`{...}`).
 * @param {string} raw
 */
function cleanHost(raw) {
	const text = raw
		.replace(/,$/, '')
		.replace(/^https?:\/\//i, '')
		.replace(/\/.*$/, '');
	const host = text.replace(/:\d+$/, '').toLowerCase();
	if (!host || host.includes('*') || host.includes('{') || host.startsWith(':')) return '';
	return host;
}

/**
 * Extrait les routes `{ host, upstream }` d'un Caddyfile monté en lecture seule, sans jamais appeler
 * l'API d'administration de Caddy. Reconnaît les blocs de site classiques (`wiki.example.org { reverse_proxy … }`),
 * les matchers nommés (`@app host a.example.org b.example.org` + `handle @app { reverse_proxy … }`) et
 * les directives en ligne (`reverse_proxy @app cible`). Ignore le bloc global `{ … }`, les extraits `(nom)`
 * et les hôtes jokers.
 * @param {string} text
 * @returns {import('./proxies.js').Route[]}
 */
export function caddyRoutes(text) {
	/** @type {Map<string, string>} */
	const routes = new Map();
	/** @type {Map<string, string[]>} */
	let matchers = new Map();
	let depth = 0;
	let skip = false;
	/** @type {string[]} */
	let siteHosts = [];
	/** @type {{ depth: number, hosts: string[] }[]} */
	let handleStack = [];

	/** @param {string[]} hosts @param {string} target */
	const record = (hosts, target) => {
		if (!hosts.length || !target || target.startsWith('{') || target.startsWith('-')) return;
		const upstream = /^https?:\/\//i.test(target) ? target : `http://${target}`;
		for (const raw of hosts) {
			const host = cleanHost(raw);
			if (host && !routes.has(host)) routes.set(host, upstream);
		}
	};

	for (const rawLine of text.split(/\r?\n/)) {
		const line = rawLine.replace(/(^|\s)#.*$/, '').trim();
		if (!line) continue;
		const opens = (line.match(/\{/g) ?? []).length;
		const closes = (line.match(/\}/g) ?? []).length;

		if (depth === 0) {
			if (line.startsWith('{') || line.startsWith('(')) {
				skip = true;
			} else if (opens > closes) {
				skip = false;
				const header = line.slice(0, line.indexOf('{')).trim();
				siteHosts = header.split(/[\s,]+/).filter(Boolean);
				matchers = new Map();
				handleStack = [];
			}
			depth = Math.max(0, depth + opens - closes);
			if (depth === 0) {
				skip = false;
				siteHosts = [];
				matchers = new Map();
				handleStack = [];
			}
			continue;
		}

		if (!skip) {
			// Matcher nommé : `@nom host a.example.org b.example.org`
			const matcher = /^(@[\w-]+)\s+host\s+(.+)$/.exec(line);
			if (matcher) {
				matchers.set(matcher[1], matcher[2].split(/\s+/).filter(Boolean));
			}
			// Bloc `handle @nom { ... }` ou `handle_path @nom { ... }` (y compris sur une seule ligne).
			const handle = /^handle(?:_path)?\s+(@[\w-]+)\b/.exec(line);
			if (handle && opens > 0) {
				const matched = matchers.get(handle[1]) ?? [];
				handleStack.push({ depth: depth + 1, hosts: matched });
			}
			// Directive `reverse_proxy` (sur la ligne ou dans un `handle @nom { reverse_proxy ... }` en ligne).
			const proxy = /\breverse_proxy\s+(.+)$/.exec(line);
			if (proxy) {
				const body = proxy[1].replace(/\{.*$/, '').replace(/\}.*$/, '').trim();
				const tokens = body.split(/\s+/).filter(Boolean);
				if (tokens[0]?.startsWith('@')) {
					record(matchers.get(tokens[0]) ?? [], tokens[1] ?? '');
				} else {
					const active = handleStack.at(-1)?.hosts ?? siteHosts;
					record(active, tokens[0] ?? '');
				}
			}
		}

		depth = Math.max(0, depth + opens - closes);
		while (handleStack.length && (handleStack.at(-1)?.depth ?? 0) > depth) handleStack.pop();
		if (depth === 0) {
			skip = false;
			siteHosts = [];
			matchers = new Map();
			handleStack = [];
		}
	}
	return [...routes.entries()].map(([host, upstream]) => ({ host, upstream }));
}

/**
 * Lecture du seul point de métriques : l'API d'administration de Caddy n'est jamais sollicitée.
 * @param {{ url: string }} options Adresse complète, par exemple `http://caddy:9180/metrics`.
 * @param {typeof import('./http.server.js').request} request
 */
export function createCaddy({ url }, request) {
	return async () => {
		const { status, body } = await request(url);
		if (status !== 200) throw new Error(t('Caddy a répondu HTTP {status}', { status }));
		return parseCaddyMetrics(body);
	};
}
