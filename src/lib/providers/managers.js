import { t } from '#lib/i18n/t.js';
import { impactChain } from './impact.js';
import { ipOfUrl } from './graph.js';
import { containerOfUrl } from './places.js';

/**
 * Range les services sous ce qui les fait tourner. Rien n'est à déclarer pour voir un conteneur ou un
 * invité : un service du YAML lui apporte son lien et sa mesure, et sans service il reste visible.
 *
 * @typedef {{ name: string, state: 'up' | 'off' | 'stopped', meta: string, usage?: { cpu: number | null, mem: number | null, limit: number | null } }} Dot
 * @typedef {{ id: string, name: string, href?: string, services: string[], dots: Dot[], up: number, total: number }} Manager
 * @typedef {{ name: string, state: string, reason?: string, status?: string, ports?: number[], gateway?: boolean, needs?: string[], mounts?: string[] }} ContainerEntry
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
 * Une tuile jointe par un reverse proxy (`https://wiki.example.org`) dépend de ce qu'il sert, pas du proxy : son
 * adresse devient celle de l'amont, le temps de trouver ce qui la porte.
 * shortcut: hôtes exacts, sans joker (`*.example.org`) ; à étendre si un proxy les sert.
 * @param {any} item
 * @param {import('./proxies.js').Route[]} routes
 */
function throughProxy(item, routes) {
	const url = typeof item?.ping === 'string' ? item.ping : item?.href;
	if (!routes.length || typeof url !== 'string') return item;
	try {
		const host = new URL(url).hostname.toLowerCase();
		const route = routes.find((other) => other.host === host);
		return route ? { ...item, ping: route.upstream } : item;
	} catch {
		return item;
	}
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

const escape = (/** @type {string} */ text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Tous les `candidates` qu'un conteneur nomme : variables d'environnement (nom de conteneur ou de service
 * Compose), puis lignes de journal (nom de conteneur, ou nom de service suivi d'un port).
 * @param {{ env: string[], lines: string[] }} said `env` : `NOM=valeur`, dont seule la valeur compte.
 * @param {{ name: string, service?: string }[]} candidates
 * @returns {string[]}
 */
export function mentionsOf({ env, lines }, candidates) {
	const tokens = new Set(
		env.flatMap((entry) =>
			String(entry)
				.slice(String(entry).indexOf('=') + 1)
				.split(/[^\w.-]+/)
		)
	);
	/** @type {string[]} */
	const found = [];
	const seen = new Set();
	for (const { name, service } of candidates) {
		if (tokens.has(name) || (!!service && tokens.has(service))) {
			if (!seen.has(name)) {
				seen.add(name);
				found.push(name);
			}
		}
	}
	for (const { name, service } of candidates) {
		if (seen.has(name)) continue;
		const said = new RegExp(
			`(?<![\\w-])${escape(name)}(?![\\w-])` +
				(service ? `|(?<![\\w.-])${escape(service)}:\\d` : '')
		);
		if (lines.some((line) => said.test(line))) {
			seen.add(name);
			found.push(name);
		}
	}
	return found;
}

/**
 * Le premier des `candidates` qu'un conteneur nomme : raccourci sur `mentionsOf`.
 * @param {{ env: string[], lines: string[] }} said
 * @param {{ name: string, service?: string }[]} candidates
 * @returns {string | undefined}
 */
export const mentionOf = (said, candidates) => mentionsOf(said, candidates)[0];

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
 *   dockerManager?: 'portainer' | 'docker',
 *   tunnels?: { name: string, clients: string[] }[] | null,
 *   hostName?: string,
 *   hints?: Record<string, string | string[]>,
 *   routes?: import('./proxies.js').Route[],
 *   usage?: Record<string, { cpu: number | null, mem: number | null, limit: number | null }>
 * }} state `items` : la section `services` du YAML, à plat. `links` : l'adresse de chaque gestionnaire.
 * `tunnels` : les conteneurs qui prêtent leur réseau, et à qui. `incidents` : chaque panne à sa racine, avec ce qui
 * tombe avec elle (`impactChain`). `hosts` : la machine (invité ou hôte) qui porte chaque tuile, pour les socles par
 * hôte de la vue en étiquettes ; `hints` : le conteneur dont chacun dépend sans le déclarer (`mentionOf`) ; `routes` : où un reverse proxy renvoie chaque hôte ; `machines` : le genre de chacune (« LXC · DOCKER »), écrit en tête de son socle.
 * @returns {{ services: any[], managers: Manager[], incidents?: import('./impact.js').Incident[], hosts?: Record<string, string>, machines?: Record<string, string>, chain?: import('./impact.js').Link[] }} `chain` : tous les maillons, pour la boîte noire ; reste côté serveur.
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
	dockerManager = 'portainer',
	tunnels = null,
	hostName = '',
	hints = {},
	routes = [],
	usage = {}
}) {
	if (!containers && !guests) return { services, managers: [] };
	const containerList = containers ?? [];
	const guestList = guests ?? [];
	/** @param {string} name */
	const usageOf = (name) => {
		const u = usage?.[name];
		if (!u) return undefined;
		const cpu = u.cpu ?? null;
		const mem = u.mem ?? null;
		const limit = u.limit ?? null;
		return cpu !== null || mem !== null ? { cpu, mem, limit } : undefined;
	};
	/** @param {string} id @param {string} name @param {string} prefix */
	const isQuiet = (id, name, prefix) =>
		quietGuests.includes(id) ||
		quietGuests.includes(`${prefix}:${id}`) ||
		quietGuests.includes(`${prefix}:${name}`) ||
		quietGuests.includes(name);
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
	/** Ce qui porte chaque tuile : son conteneur ou son invité. @type {Map<string, string>} */
	const carrier = new Map();

	const merged = services.map((service) => {
		const item = throughProxy(
			items.find((other) => other.name === service.name),
			routes
		);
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
			carrier.set(service.name, `container:${container.name}`);
			const stats = usageOf(container.name);
			return {
				...service,
				...(stats ? { usage: stats } : {}),
				...(container.state === 'failing'
					? { state: 'off', meta: container.reason ?? service.meta }
					: {})
			};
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
			carrier.set(service.name, `guest:${guest.id}`);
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
						return isQuiet(guest.id, guest.name, 'guest')
							? { name: guest.name, state: 'stopped', meta: `${label} · ${t('éteint')}` }
							: { name: guest.name, state: 'off', meta: `${label} · ${t('arrêté')}` };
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
					.map((container) => {
						const stats = usageOf(container.name);
						return {
							name: container.name,
							state:
								container.state === 'failing'
									? 'off'
									: container.state === 'running'
										? 'up'
										: 'stopped',
							meta: container.reason ?? container.status ?? '',
							...(stats ? { usage: stats } : {})
						};
					})
			)
		);
	}
	if (elsewhere.length) managers.push(manager('other', t('Autres'), elsewhere, []));
	const chain = impactLinks();
	return { services: merged, managers, chain, incidents: impactChain(chain), ...hostsOf(chain) };

	/**
	 * La machine la plus proche au-dessus de chaque tuile : l'invité qui la porte, sinon l'hôte ; et le genre de
	 * chacune, l'invité Docker dit comme tel. @param {import('./impact.js').Link[]} chain
	 */
	function hostsOf(chain) {
		const byId = new Map(chain.map((link) => [link.id, link]));
		/** @type {Record<string, string>} */
		const hosts = {};
		/** @type {Record<string, string>} */
		const machines = {};
		for (const link of chain) {
			if (link.kind !== 'service') continue;
			let up = link.parent ? byId.get(link.parent) : undefined;
			while (up && up.kind !== 'guest' && up.kind !== 'host')
				up = up.parent ? byId.get(up.parent) : undefined;
			if (!up) continue;
			hosts[link.name] = up.name;
			const guest = guestList.find((g) => up && up.id === `guest:${g.id}`);
			const docker = !!guest && !!dockerIp && addresses[guest.id] === dockerIp;
			machines[up.name] =
				up.kind === 'host' ? 'PVE' : [guest?.kind, docker && 'DOCKER'].filter(Boolean).join(' · ');
		}
		return { hosts, machines };
	}

	/** Les maillons de `impactChain` : l'hôte, ses invités, les conteneurs et les tuiles, chacun sous ce qui le porte. */
	function impactLinks() {
		const lender = new Map(
			(tunnels ?? []).flatMap(({ name, clients }) => clients.map((client) => [client, name]))
		);
		const lends = new Set((tunnels ?? []).filter((t) => t.clients.length).map((t) => t.name));
		// Ceux dont un autre a besoin (`depends_on` de Compose) : arrêtés, ils emportent les autres.
		const hintValues = Object.values(hints).flatMap((v) => (Array.isArray(v) ? v : v ? [v] : []));
		const needed = new Set([...containerList.flatMap((c) => c.needs ?? []), ...hintValues]);
		/** @param {ContainerEntry} container @returns {string[]} */
		const declared = (container) => {
			const net = lender.get(container.name);
			return [...new Set([...(net ? [net] : []), ...(container.needs ?? [])])];
		};
		const byName = new Map(containerList.map((c) => [c.name, c]));
		/** @type {Map<string, string[]>} */
		const kept = new Map();
		/** `from` peut-il déjà remonter jusqu'à `target` (parents déclarés + indices gardés) ? @param {string} from @param {string} target */
		const reaches = (from, target) => {
			const seen = new Set([from]);
			const queue = [from];
			while (queue.length) {
				const cur = /** @type {string} */ (queue.shift());
				if (cur === target) return true;
				const c = byName.get(cur);
				const ups = [...(c ? declared(c) : []), ...(kept.get(cur) ?? [])];
				for (const up of ups) {
					if (!seen.has(up)) {
						seen.add(up);
						queue.push(up);
					}
				}
			}
			return false;
		};
		// Les indices gardés, dans l'ordre : un indice qui bouclerait (A nomme B, B nomme A) est oublié.
		for (const [child, raw] of Object.entries(hints)) {
			const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
			for (const hinted of list) {
				if (!hinted || hinted === child || reaches(hinted, child)) continue;
				const prev = kept.get(child) ?? [];
				if (!prev.includes(hinted)) kept.set(child, [...prev, hinted]);
			}
		}
		/** @param {ContainerEntry} container @returns {string[]} */
		const parentsOfContainer = (container) => [
			...new Set([...declared(container), ...(kept.get(container.name) ?? [])])
		];
		const dockerGuest = dockerIp
			? guestList.find((guest) => addresses[guest.id] === dockerIp)
			: undefined;
		const isContainerDown = (/** @type {ContainerEntry} */ container) =>
			!isQuiet(container.name, container.name, 'container') &&
			(container.state === 'failing' ||
				(container.state !== 'running' &&
					(lends.has(container.name) || needed.has(container.name))));
		const downContainers = new Set(containerList.filter(isContainerDown).map((c) => c.name));
		// Tuiles tombées portées par un conteneur (ex. NFS « hard » : conteneur vivant mais service figé).
		const downTileContainers = new Set(
			merged
				.filter((s) => s.state === 'off' && !isQuiet(s.name, s.name, 'service'))
				.map((s) => carrier.get(s.name))
				.filter((id) => typeof id === 'string' && id.startsWith('container:'))
				.map((id) => /** @type {string} */ (id).slice('container:'.length))
		);
		const SHARE_ROOT = /^(\/(?:mnt|media|srv|nfs|smb|net)\/[^/]+)/;
		/** @param {string} mount */
		const shareKey = (mount) => SHARE_ROOT.exec(mount)?.[1] ?? mount;
		/** @type {Map<string, ContainerEntry[]>} */
		const mountUsers = new Map();
		for (const container of containerList) {
			for (const mount of container.mounts ?? []) {
				const key = shareKey(mount);
				const list = mountUsers.get(key) ?? [];
				if (!list.includes(container)) list.push(container);
				mountUsers.set(key, list);
			}
		}
		/** Conteneur tombé sans qu'un parent conteneur ne le soit déjà (évite d'accuser le montage). @param {ContainerEntry} c */
		const mountAffected = (c) =>
			(downContainers.has(c.name) || downTileContainers.has(c.name)) &&
			!parentsOfContainer(c).some((p) => downContainers.has(p));
		/** @type {Set<string>} */
		const downMounts = new Set();
		/** @type {import('./impact.js').Link[]} */
		const chain = [];
		if (guests) chain.push({ id: 'host', name: hostName || 'Proxmox', kind: 'host' });
		for (const guest of guestList) {
			chain.push({
				id: `guest:${guest.id}`,
				name: guest.name,
				kind: 'guest',
				parent: 'host',
				// Un arrêt déclaré n'est pas une panne.
				down: guest.status !== 'running' && !isQuiet(guest.id, guest.name, 'guest'),
				reason: guest.status !== 'running' ? t('arrêté') : undefined
			});
		}
		for (const [mount, users] of mountUsers) {
			if (users.length < 2) continue;
			const broken = users.filter(mountAffected);
			if (broken.length < 2) continue;
			downMounts.add(mount);
			chain.push({
				id: `mount:${mount}`,
				name: mount,
				kind: 'mount',
				parent: dockerGuest ? `guest:${dockerGuest.id}` : undefined,
				down: true,
				reason: t('partage commun')
			});
		}
		for (const container of containerList) {
			const via = parentsOfContainer(container).map((name) => `container:${name}`);
			const shared = [...new Set((container.mounts ?? []).map(shareKey))]
				.filter((mount) => downMounts.has(mount))
				.map((mount) => `mount:${mount}`);
			const allParents = [...new Set([...via, ...shared])];
			if (!allParents.length && dockerGuest) allParents.push(`guest:${dockerGuest.id}`);
			chain.push({
				id: `container:${container.name}`,
				name: container.name,
				kind: 'container',
				parent: allParents[0],
				...(allParents.length > 1 ? { parents: allParents } : {}),
				// Arrêté, il ne tombe que s'il prête son réseau ou qu'un autre en dépend, sauf arrêt déclaré.
				down: downContainers.has(container.name),
				reason: container.reason ?? (container.state !== 'running' ? container.status : undefined)
			});
		}
		for (const service of merged) {
			chain.push({
				id: `service:${service.name}`,
				name: service.name,
				kind: 'service',
				parent: carrier.get(service.name),
				down: service.state === 'off' && !isQuiet(service.name, service.name, 'service'),
				reason: service.state === 'off' ? service.meta : undefined,
				...(service.severity ? { severity: service.severity } : {})
			});
		}
		return chain;
	}
}
