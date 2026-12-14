import { containerOfItem } from './managers.js';
import { hostOfUrl } from './places.js';

/** Une machine très chargée n'envoie pas tout : la carte n'en loge de toute façon qu'une partie. */
export const MAX_ROWS = 40;

/**
 * @typedef {{ name: string, rateIn: number | null, rateOut: number | null, web: boolean, docker: boolean, via: string, state: string }} ZoomRow
 *   `rateIn`, `rateOut` : octets par seconde reçus et envoyés. `web` : mesurés par Caddy (ce qui passe par
 *   le reverse proxy), sinon par le compteur du conteneur (tout son trafic). `docker` : un conteneur, et non
 *   un service posé sur la machine elle-même. `via` : le tunnel VPN qui porte son réseau, et donc son trafic.
 */

/**
 * Ce qui tourne sur une machine, et ses débits : ses conteneurs si c'est l'hôte Docker, et les tuiles de
 * Services qui y vivent. Une tuile rejoint son conteneur ; servie par Caddy, elle prend ses chiffres, ce
 * qui vient vraiment de dehors.
 * @param {{
 *   ip: string,
 *   items: { name: string, href?: string, ping?: string | false, container?: string }[],
 *   containers?: import('./managers.js').ContainerEntry[] | null,
 *   tunnels?: { name: string, clients: string[] }[] | null,
 *   dockerIp?: string,
 *   resolve?: (url: unknown) => string,
 *   measures: Record<string, number | null | undefined>
 * }} state
 * @returns {{ rows: ZoomRow[], more: number }} Du plus actif au moins actif : la carte garde ce qu'elle
 *   peut loger, pas plus.
 */
export function machineRows({ ip, items, containers, tunnels, dockerIp, resolve, measures }) {
	if (!ip) return { rows: [], more: 0 };
	const onDocker = ip === dockerIp ? (containers ?? []) : [];
	const where = (/** @type {{ ping?: string | false, href?: string }} */ item) =>
		typeof item.ping === 'string' ? item.ping : item.href;
	const via = (/** @type {string} */ name) =>
		(tunnels ?? []).find((tunnel) => tunnel.clients.includes(name))?.name ?? '';
	/** @param {string | undefined} href */
	const web = (href) => {
		const host = hostOfUrl(href);
		const total = host ? measures[`caddy.host.${host}`] : null;
		if (typeof total !== 'number') return null;
		const sent = measures[`caddy.host.${host}.sent`] ?? 0;
		// Les requêtes entrent ; les réponses, le reste du total, repartent.
		return { rateIn: sent, rateOut: Math.max(0, total - sent) };
	};

	/** @type {ZoomRow[]} */
	const rows = [];
	const used = new Set();
	for (const item of items) {
		const { container, through } = containerOfItem(item, item.name, onDocker, dockerIp ?? '');
		const here = container || through || (resolve && resolve(where(item)) === ip);
		if (!here) continue;
		if (container) used.add(container.name);
		const fromCaddy = web(item.href);
		// Joint par l'adresse d'un tunnel : son trafic est dans celui du tunnel.
		const own = container ? via(container.name) : (through?.name ?? '');
		rows.push({
			name: item.name,
			web: !!fromCaddy,
			docker: !!(container || through),
			via: own,
			state: container?.state ?? 'running',
			...(fromCaddy ??
				(container && !own
					? {
							rateIn: measures[`docker.${container.name}.down`] ?? null,
							rateOut: measures[`docker.${container.name}.up`] ?? null
						}
					: { rateIn: null, rateOut: null }))
		});
	}
	// Les conteneurs sans tuile : à leur nom, au compteur de leur réseau.
	for (const container of onDocker) {
		if (used.has(container.name) || container.state === 'stopped') continue;
		const own = via(container.name);
		rows.push({
			name: container.name,
			web: false,
			docker: true,
			via: own,
			state: container.state,
			rateIn: own ? null : (measures[`docker.${container.name}.down`] ?? null),
			rateOut: own ? null : (measures[`docker.${container.name}.up`] ?? null)
		});
	}
	const weight = (/** @type {ZoomRow} */ row) => (row.rateIn ?? 0) + (row.rateOut ?? 0);
	rows.sort((a, b) => weight(b) - weight(a) || a.name.localeCompare(b.name));
	return { rows: rows.slice(0, MAX_ROWS), more: Math.max(0, rows.length - MAX_ROWS) };
}
