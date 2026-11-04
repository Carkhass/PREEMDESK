/** Arrêts demandés : `docker stop` envoie SIGTERM (143), ce n'est pas une panne. */
const CLEAN_EXIT = new Set([0, 143]);

/**
 * Raison pour laquelle un conteneur mérite une alerte, ou `null` s'il va bien.
 * @param {{ State?: string, Status?: string }} container
 */
export function containerProblem({ State: state, Status: status = '' }) {
	if (status.includes('(unhealthy)')) return 'unhealthy';
	if (state === 'restarting') return 'redémarre en boucle';
	if (state === 'dead') return 'mort';
	if (state === 'exited') {
		const code = Number(/Exited \((\d+)\)/.exec(status)?.[1] ?? 0);
		if (!CLEAN_EXIT.has(code)) return `arrêté, code ${code}`;
	}
	return null;
}

/**
 * @param {any[]} containers Réponse Docker, tous environnements confondus.
 * @param {string[]} [ignore] Conteneurs à ne pas signaler.
 */
export function mapContainers(containers, ignore = []) {
	const named = containers.map((container) => ({
		...container,
		name: String(container.Names?.[0] ?? container.Id ?? '—').replace(/^\//, '')
	}));
	const gateways = named.filter((container) => /gluetun/i.test(container.Image ?? ''));
	const gatewayIds = new Set(gateways.map((container) => container.Id));
	const behind = named.filter((container) => {
		const mode = String(container.HostConfig?.NetworkMode ?? '');
		return mode.startsWith('container:') && gatewayIds.has(mode.slice('container:'.length));
	});
	return {
		vpn: gateways.length
			? { gateways: gateways.length, clients: behind.map((container) => container.name) }
			: null,
		total: named.length,
		running: named.filter((container) => container.State === 'running').length,
		failing: named
			.filter((container) => !ignore.includes(container.name))
			.flatMap((container) => {
				const reason = containerProblem(container);
				return reason ? [{ name: container.name, reason }] : [];
			})
	};
}

/**
 * Lecture seule : uniquement des GET, sur la liste des environnements et de leurs conteneurs.
 * @param {{ url: string, key: string, insecure?: boolean, ignore?: string[] }} options
 * @param {ReturnType<typeof import('./json.js').jsonClient>} json
 */
export function createPortainer({ url, key, insecure = false, ignore }, json) {
	const settings = { headers: { 'X-API-Key': key }, insecure, label: 'Portainer' };
	return async () => {
		const environments = await json(`${url}/api/endpoints`, settings);
		const lists = await Promise.all(
			environments.map((/** @type {any} */ environment) =>
				json(`${url}/api/endpoints/${environment.Id}/docker/containers/json?all=1`, settings)
			)
		);
		return mapContainers(lists.flat(), ignore);
	};
}
