/**
 * Gatus : chaque sonde (`/api/v1/endpoints/statuses`) et son dernier résultat, dans la forme des sondes
 * d'Uptime Kuma (`mapUptimeKuma`), pour la même carte Disponibilité.
 */
import { basicAuth } from '#lib/sources/common.js';
import { splitLogin } from './json.js';

const RANK = { down: 0, pending: 1, maintenance: 2, up: 3 };

/** @param {any} endpoints */
export function mapGatus(endpoints) {
	const rows = (Array.isArray(endpoints) ? endpoints : [])
		.filter((endpoint) => endpoint?.name)
		.map((endpoint) => {
			const results = Array.isArray(endpoint.results) ? endpoint.results : [];
			const last = results.at(-1);
			const duration = Number(last?.duration);
			return {
				name: endpoint.group ? `${endpoint.group} / ${endpoint.name}` : String(endpoint.name),
				type: '',
				state: /** @type {'down' | 'up' | 'pending' | 'maintenance'} */ (
					!last ? 'pending' : last.success ? 'up' : 'down'
				),
				// Gatus compte en nanosecondes.
				ms: Number.isFinite(duration) && duration >= 0 ? Math.round(duration / 1e6) : null,
				certDays: null
			};
		})
		.sort((a, b) => RANK[a.state] - RANK[b.state] || a.name.localeCompare(b.name));
	return {
		total: rows.length,
		up: rows.filter((row) => row.state === 'up').length,
		down: rows.filter((row) => row.state === 'down').length,
		rows,
		label: 'Gatus'
	};
}

/**
 * @param {{ url: string, login?: string, insecure?: boolean }} config
 * @param {ReturnType<typeof import('./json.js').jsonClient>} json
 */
export function createGatus(config, json) {
	const url = `${config.url.replace(/\/+$/, '')}/api/v1/endpoints/statuses`;
	const login = config.login ? splitLogin(config.login) : null;
	const headers = login ? { Authorization: basicAuth(login.user, login.password) } : undefined;
	return async () =>
		mapGatus(await json(url, { label: 'Gatus', insecure: config.insecure, headers }));
}
