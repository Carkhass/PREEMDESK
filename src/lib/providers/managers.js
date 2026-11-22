import { ipOfUrl } from './graph.js';
import { containerOfUrl } from './places.js';

/**
 * Range les services sous ce qui les fait tourner. Rien n'est à déclarer pour voir un conteneur ou un
 * invité : un service du YAML lui apporte son lien et sa mesure, et sans service il reste visible.
 *
 * @typedef {{ name: string, state: 'up' | 'off' | 'stopped', meta: string }} Dot
 * @typedef {{ id: string, name: string, href?: string, services: string[], dots: Dot[], up: number, total: number }} Manager
 * @typedef {{ name: string, state: string, reason?: string, status?: string, ports?: number[], gateway?: boolean }} ContainerEntry
 * @typedef {{ id: string, name: string, kind?: string, status?: string }} GuestEntry
 */

/** Sonarr, sonarr et son-arr sont le même nom. */
const norm = (/** @type {unknown} */ name) =>
	String(name)
		.toLowerCase()
		.replace(/[^a-z0-9]/g, '');

/** @param {any} item Un service du YAML. */
function endpointOf(item) {
	const url = typeof item?.ping === 'string' ? item.ping : item?.href;
	const ip = ipOfUrl(url);
	if (!ip) return { ip: '', port: 0 };
	const { port, protocol } = new URL(url);
	return { ip, port: Number(port) || (protocol === 'https:' ? 443 : 80) };
}

/**
 * Le conteneur d'un service du YAML : nommé (`container:`), du même nom, à l'adresse d'un conteneur, ou au
 * port qu'il publie sur l'hôte Docker. `through` : le tunnel dont il emprunte l'adresse
 * (`http://gluetun:9696`), quand c'est lui que l'adresse nomme.
 * @template {ContainerEntry} C
 * @param {any} item
 * @param {string} name
 * @param {C[]} containerList
 * @param {string} dockerIp
 * @returns {{ container: C | undefined, through: C | undefined }}
 */
export function containerOfItem(item, name, containerList, dockerIp) {
	const { ip, port } = endpointOf(item);
	// Une adresse qui nomme un conteneur (`http://seerr:5055`, réseau Docker sans port publié).
	const addressed = containerOfUrl(
		typeof item?.ping === 'string' ? item.ping : item?.href,
		containerList
	);
	const container =
		(item?.container && containerList.find((c) => c.name === item.container)) ||
		containerList.find((c) => norm(c.name) === norm(name)) ||
		// Un tunnel prête son réseau à d'autres : ce qui passe par lui n'est pas lui.
		(addressed && !addressed.gateway ? addressed : undefined) ||
		// Un port publié par un tunnel appartient à ceux qui passent par lui, pas à ce service.
		(ip && ip === dockerIp
			? containerList.find((c) => !c.gateway && c.ports?.includes(port))
			: undefined);
	return { container: container || undefined, through: container ? undefined : addressed };
}

/**
 * @param {{
 *   services: any[],
 *   items?: any[],
 *   containers?: ContainerEntry[] | null,
 *   dockerIp?: string,
 *   guests?: GuestEntry[] | null,
 *   addresses?: Record<string, string>,
 *   hostIp?: string,
 *   quietGuests?: string[],
 *   links?: Record<string, string | null>,
 *   dockerManager?: 'portainer' | 'docker'
 * }} state `items` : la section `services` du YAML, à plat. `links` : l'adresse de chaque gestionnaire.
 * @returns {{ services: any[], managers: Manager[] }}
 */
export function groupByManager({
	services,
	items = [],
	containers,
	dockerIp = '',
	guests,
	addresses = {},
	hostIp = '',
	quietGuests = [],
	links = {},
	dockerManager = 'portainer'
}) {
	if (!containers && !guests) return { services, managers: [] };
	const containerList = containers ?? [];
	const guestList = guests ?? [];
	/** @type {Set<string>} */
	const usedContainers = new Set();
	/** @type {Set<string>} */
	const usedGuests = new Set();
	/** @type {string[]} */
	const onProxmox = [];
	/** @type {string[]} */
	const onDocker = [];
	/** @type {string[]} */
	const elsewhere = [];

	const merged = services.map((service) => {
		const item = items.find((other) => other.name === service.name);
		const { ip } = endpointOf(item);
		const name = norm(service.name);
		const { container, through: addressed } = containerOfItem(
			item,
			service.name,
			containerList,
			dockerIp
		);
		if (container) {
			usedContainers.add(container.name);
			onDocker.push(service.name);
			return container.state === 'failing'
				? { ...service, state: 'off', meta: container.reason ?? service.meta }
				: service;
		}
		// Joint par le nom d'un tunnel (`http://gluetun:9696`) : il tourne dans Docker, derrière lui.
		if (addressed) {
			onDocker.push(service.name);
			return service;
		}

		const guest =
			(item?.guest != null && guestList.find((g) => g.id === String(item.guest))) ||
			guestList.find((g) => norm(g.name) === name) ||
			(ip && ip !== dockerIp ? guestList.find((g) => addresses[g.id] === ip) : undefined);
		if (guest) {
			usedGuests.add(guest.id);
			onProxmox.push(service.name);
		} else if (guests && ip && ip === hostIp) onProxmox.push(service.name);
		else if (containers && ip && ip === dockerIp) onDocker.push(service.name);
		else elsewhere.push(service.name);
		return service;
	});

	const stateOfName = new Map(merged.map((service) => [service.name, service.state]));
	/**
	 * @param {string} id
	 * @param {string} name
	 * @param {string[]} names
	 * @param {Dot[]} dots
	 * @returns {Manager}
	 */
	const manager = (id, name, names, dots) => ({
		id,
		name,
		...(links[id] ? { href: links[id] } : {}),
		services: names,
		dots,
		up:
			names.filter((item) => stateOfName.get(item) === 'up').length +
			dots.filter((dot) => dot.state === 'up').length,
		total: names.length + dots.length
	});

	/** @type {Manager[]} */
	const managers = [];
	if (guests) {
		managers.push(
			manager(
				'proxmox',
				'Proxmox',
				onProxmox,
				guestList
					.filter((guest) => !usedGuests.has(guest.id))
					.map((guest) => {
						const label = [guest.kind, guest.id].filter(Boolean).join(' ');
						if (guest.status === 'running') return { name: guest.name, state: 'up', meta: label };
						// Proxmox ne dit pas pourquoi il est arrêté : c'est une panne, sauf arrêt déclaré.
						return quietGuests.includes(guest.id)
							? { name: guest.name, state: 'stopped', meta: `${label} · éteint` }
							: { name: guest.name, state: 'off', meta: `${label} · arrêté` };
					})
			)
		);
	}
	if (containers) {
		managers.push(
			manager(
				dockerManager,
				dockerManager === 'docker' ? 'Docker' : 'Portainer',
				onDocker,
				containerList
					.filter((container) => !usedContainers.has(container.name))
					.map((container) => ({
						name: container.name,
						state:
							container.state === 'failing'
								? 'off'
								: container.state === 'running'
									? 'up'
									: 'stopped',
						meta: container.reason ?? container.status ?? ''
					}))
			)
		);
	}
	if (elsewhere.length) managers.push(manager('other', 'Autres', elsewhere, []));
	return { services: merged, managers };
}
