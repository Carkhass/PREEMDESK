import { formatRate } from '#lib/format.js';
import { t } from '#lib/i18n/t.js';
import { clusterGuests } from './cluster.js';
import { hostOfUrl } from './places.js';

/**
 * Le graphe du homelab, commun à Flux et à Topologie : les liens viennent de la config ou de la
 * détection, les invités et les états viennent des API.
 *
 * Deux règles : le graphe n'affirme jamais une panne sans preuve, ni un débit sans mesure.
 *
 * @typedef {'up' | 'down' | 'off' | 'unknown'} NodeState
 * @typedef {{ id: string, kind: string, name: string, label?: string, status?: string, guest?: string, ip?: string, metric?: string, volume?: string }} NodeConfig
 * @typedef {{ from: string, to: string, kind: string, label?: string, metric?: string, views?: string[] }} LinkConfig
 * @typedef {{ nodes?: NodeConfig[], links?: LinkConfig[], note?: string }} GraphConfig
 * @typedef {{
 *   services?: any[],
 *   checks?: any[],
 *   guests?: any[],
 *   node?: any,
 *   volumes?: any[],
 *   metrics?: Record<string, string | null>,
 *   containers?: { failing?: { name: string }[], refs?: { name: string }[] } | null,
 *   unwatched?: string[],
 *   switchedOff?: string[],
 *   measures?: Record<string, number | null | undefined>,
 *   guestRates?: Record<string, number | null>,
 *   addresses?: Record<string, string>,
 *   hosted?: { name: string, severity?: string, host?: string, ip?: string }[],
 *   hostName?: string,
 *   hostIp?: string,
 *   hasHost?: boolean,
 *   hosts?: { id: string, ip: string, node?: any }[]
 * }} GraphState `hosts` : les autres Proxmox que le premier (`otherHost`).
 */

export const NODE_KINDS = [
	'internet',
	'router',
	'tunnel',
	'proxy',
	'dns',
	'clients',
	'host',
	'guest',
	'container',
	'nas',
	'vpn',
	'device',
	'broker'
];
export const LINK_KINDS = [
	'wan',
	'https',
	'http',
	'tunnel',
	'dns',
	'storage',
	'mount',
	'backup',
	'vpn',
	'mqtt',
	'rtsp',
	'other'
];
export const LENSES = ['acces', 'entrant', 'sortant', 'stockage', 'maison', 'tout'];

/**
 * Un autre Proxmox que le premier : son hôte et ses invités portent le nom de sa source (`pve-garage/host`,
 * `pve-garage/205`), deux hôtes pouvant numéroter pareil. Le premier garde `host` et ses numéros nus.
 * @param {string} source
 */
export const otherHost = (source) => `${source}/host`;

/**
 * L'hôte d'un nœud invité : celui qui le porte dans un cluster (`on`, posé par `joinGuests`), sinon celui de son
 * préfixe (`pve-garage/205` → `pve-garage/host`) ; `null` pour le premier.
 * @param {{ guest?: string | null, on?: string | null }} node
 */
export const hostOfGuest = ({ guest, on }) =>
	on !== undefined
		? on
		: guest?.includes('/')
			? otherHost(guest.slice(0, guest.indexOf('/')))
			: null;

/**
 * Les invités et adresses de tous les Proxmox. Un cluster les rend une fois par source : chacun garde le numéro
 * de la première déclarée, même en panne, celui des topologies déjà écrites, et le nœud qui le porte (`on`).
 * @param {{ source: string, cluster?: import('./cluster.js').Cluster | null, guests?: any[] | null, addresses?: Record<string, string> | null }[]} reads
 * Dans l'ordre du YAML.
 * @param {string | undefined} main Le premier Proxmox, dont les numéros restent nus.
 * @returns {{ guests: any[], addresses: Record<string, string>, twins: Record<string, string> }} `twins` : le
 * numéro écarté d'un invité (`pve-garage/205`) vers celui qu'il garde.
 */
export function joinGuests(reads, main) {
	/** @param {string} source @param {string} id */
	const idOf = (source, id) => (source === main ? id : `${source}/${id}`);
	/** @type {Record<string, string>} */
	const twins = {};
	const guests = clusterGuests(reads).map(({ guest, read, first, home }) => {
		const id = idOf(first, guest.id);
		for (const { source } of read.cluster?.members ?? [])
			if (source !== first) twins[idOf(source, guest.id)] = id;
		return { ...guest, id, ...(home ? { on: home === main ? null : otherHost(home) } : {}) };
	});
	/** @type {Record<string, string>} */
	const addresses = {};
	for (const read of reads) {
		for (const [number, ip] of Object.entries(read.addresses ?? {})) {
			const id = idOf(read.source, number);
			addresses[twins[id] ?? id] ??= ip;
		}
	}
	return { guests, addresses, twins };
}

/**
 * Une topologie écrite avec les deux numéros d'un même invité de cluster, ramenée à celui qu'il garde.
 * @template {GraphConfig & { unwatched?: string[], switchedOff?: string[] }} T
 * @param {T} graph
 * @param {Record<string, string>} twins De `joinGuests`.
 * @returns {T}
 */
export function renameTwins(graph, twins) {
	if (!Object.keys(twins).length) return graph;
	/** @param {string} id */
	const keep = (id) => twins[id] ?? id;
	/** @param {string} reference */
	const keepReference = (reference) =>
		reference.startsWith('guest:') ? `guest:${keep(reference.slice(6))}` : keep(reference);
	const nodes = graph.nodes?.map((node) => ({
		...node,
		...(node.guest ? { guest: keep(node.guest) } : {}),
		...(node.status ? { status: keepReference(node.status) } : {})
	}));
	// Un nœud peut porter ce numéro comme identifiant : ses liens et ses marques le visent toujours.
	const named = new Set(nodes?.map((node) => node.id));
	/** @param {string} id */
	const end = (id) => (named.has(id) ? id : keep(id));
	/** @type {Set<string>} */
	const drawn = new Set();
	const links = graph.links
		?.map((link) => ({ ...link, from: end(link.from), to: end(link.to) }))
		// Le même lien écrit pour chaque numéro ne se trace qu'une fois.
		.filter((link, i) => {
			const key = `${linkKey(link)}|${link.metric ?? ''}|${link.label ?? ''}`;
			const { from, to } = /** @type {LinkConfig[]} */ (graph.links)[i];
			const twin = (link.from !== from || link.to !== to) && drawn.has(key);
			drawn.add(key);
			return !twin;
		});
	/** @param {string[] | undefined} ids */
	const marks = (ids) => ids && [...new Set([...ids, ...ids.map(keepReference)])];
	return {
		...graph,
		nodes,
		links,
		unwatched: marks(graph.unwatched),
		switchedOff: marks(graph.switchedOff)
	};
}

/** @type {Record<string, string>} */
const LENS_OF_KIND = {
	wan: 'entrant',
	https: 'acces',
	http: 'acces',
	tunnel: 'acces',
	dns: 'acces',
	storage: 'stockage',
	mount: 'stockage',
	backup: 'stockage',
	vpn: 'sortant',
	mqtt: 'maison',
	rtsp: 'maison',
	other: 'maison'
};

/** @type {Record<string, string>} */
const ROLES = {
	internet: 'Sortie Internet',
	router: 'Passerelle',
	tunnel: 'Tunnel',
	proxy: 'Reverse proxy',
	dns: 'DNS',
	clients: 'Appareils',
	host: 'Hôte',
	guest: 'Invité',
	container: 'Conteneur',
	nas: 'Stockage',
	vpn: 'Sortie VPN',
	device: 'Appareil',
	broker: 'Messages'
};

/** Le rôle d'un nœud, d'après son genre seul. @param {string} kind */
export const roleName = (kind) => t(ROLES[kind] ?? 'Nœud');

const SEVERITIES = ['info', 'warning', 'critical'];
const DEFAULT_SERVICE_SEVERITY = 'warning';

/**
 * @param {string | undefined} reference `service:Nom`, `check:Nom` ou `guest:ID`
 * @param {GraphState} state
 * @returns {NodeState}
 */
export function stateOf(reference, state) {
	const separator = reference?.indexOf(':') ?? -1;
	if (!reference || separator < 0) return 'unknown';
	const kind = reference.slice(0, separator);
	const name = reference.slice(separator + 1);

	if (kind === 'service') {
		const service = state.services?.find((item) => item.name === name);
		if (!service || service.state === 'unknown') return 'unknown';
		return service.state === 'off' ? 'down' : 'up';
	}
	if (kind === 'check') {
		const check = state.checks?.find((item) => item.name === name);
		if (!check || check.unknown) return 'unknown';
		return check.ok ? 'up' : 'down';
	}
	if (kind === 'guest') {
		const guest = state.guests?.find((item) => item.id === name);
		if (!guest) return 'unknown';
		// Proxmox ne dit pas pourquoi un invité est arrêté : c'est une panne, sauf si on l'a déclaré éteint.
		return guest.status === 'running' ? 'up' : 'down';
	}
	if (kind === 'container') {
		const { containers } = state;
		// Arrêté proprement ou supprimé : rien ne prouve une panne.
		if (containers?.failing?.some((item) => item.name === name)) return 'down';
		return containers?.refs?.some((item) => item.name === name) ? 'up' : 'unknown';
	}
	return 'unknown';
}

/** @param {string | undefined} ip */
const shortIp = (ip) => (ip ? `.${ip.split('.').at(-1)}` : '');

/**
 * Le pire niveau parmi les services hébergés.
 * @param {{ severity?: string }[]} services
 */
function worstOf(services) {
	let worst = -1;
	for (const service of services) {
		worst = Math.max(worst, SEVERITIES.indexOf(service.severity ?? DEFAULT_SERVICE_SEVERITY));
	}
	return worst < 0 ? null : SEVERITIES[worst];
}

/**
 * Nœud prêt à afficher : ce qui vient de la config, complété par ce que les API disent de lui.
 * @param {NodeConfig} config
 * @param {GraphState} state
 */
function nodeView(config, state) {
	const guest = config.guest ? state.guests?.find((item) => item.id === config.guest) : null;
	const isHost = config.kind === 'host';
	const other = isHost ? state.hosts?.find((host) => host.id === config.id) : null;
	const node = isHost ? (other ? other.node : state.node) : null;
	const ip =
		config.ip ??
		(config.guest ? state.addresses?.[config.guest] : isHost ? (other?.ip ?? state.hostIp) : '');
	const volume = config.volume ? state.volumes?.find((item) => item.name === config.volume) : null;
	const rate = config.guest ? state.guestRates?.[config.guest] : null;
	const typeLabel = guest
		? `${guest.kind} ${guest.id.split('/').at(-1)}`
		: config.guest
			? t('invité {id}', { id: config.guest })
			: '';

	/** @type {NodeState} */
	let nodeState = stateOf(config.status, state);
	if (nodeState === 'unknown' && config.guest) nodeState = stateOf(`guest:${config.guest}`, state);
	if (nodeState === 'unknown' && isHost && node) nodeState = 'up';

	const hosted = ip ? (state.hosted ?? []).filter((service) => service.ip === ip) : [];
	const metric = config.metric ? state.metrics?.[config.metric] : null;
	const nodeName = (guest && config.kind === 'guest' ? guest.name : config.name) ?? config.id;
	const isSwitchedOff =
		state.switchedOff?.includes(config.id) ||
		(!!config.status && state.switchedOff?.includes(config.status)) ||
		(!!config.guest &&
			(state.switchedOff?.includes(config.guest) ||
				state.switchedOff?.includes(`guest:${config.guest}`))) ||
		state.switchedOff?.includes(`guest:${nodeName}`) ||
		state.switchedOff?.includes(`service:${nodeName}`) ||
		false;
	// Déclaré éteint : l'arrêt est voulu. S'il se relance, il redevient simplement en ligne.
	if (nodeState === 'down' && isSwitchedOff) nodeState = 'off';
	// On ne le surveille plus : plus rien n'est affirmé sur lui, et donc aucune panne.
	const unwatched = state.unwatched?.includes(config.id) ?? false;
	if (unwatched) nodeState = 'unknown';

	return {
		id: config.id,
		kind: config.kind,
		name: nodeName,
		role: [roleName(config.kind), typeLabel].filter(Boolean).join(' · '),
		sub: [config.label, typeLabel, shortIp(ip), metric, volume?.value].filter(Boolean).join(' · '),
		// Les morceaux de `sub`, séparés : le Plan 2D réserve la place de ce qui bouge, l'export masque ce qui est écrit
		// à la main. `measure` et `stored` valent `null` quand la config n'en demande pas, vide quand la source se tait.
		type: typeLabel,
		label: config.label ?? '',
		measure: config.metric ? String(state.metrics?.[`${config.metric}.all`] ?? metric ?? '') : null,
		stored: config.volume ? String(volume?.value ?? '') : null,
		ip: ip || '',
		state: nodeState,
		unwatched,
		switchedOff: isSwitchedOff,
		guest: config.guest ?? null,
		...(guest?.on !== undefined ? { on: guest.on } : {}),
		cpu: guest ? guest.cpu : node ? node.cpu : null,
		ram: guest ? Math.round(guest.memPct) : node ? node.ram : null,
		full: volume ? Math.round(volume.pct) : null,
		// Le trafic d'une machine n'est pas celui d'un lien : il reste sur sa fiche, libellé « total ».
		total: rate == null ? '' : `total ${formatRate(rate)}`,
		services: hosted.length,
		impact: worstOf(hosted)
	};
}

/**
 * Complète la config avec l'hôte et les invités que Proxmox connaît.
 * @param {NodeConfig[]} declared
 * @param {GraphState} state
 * @returns {NodeConfig[]}
 */
function completeNodes(declared, state) {
	const nodes = [...declared];
	const known = new Set(declared.map((node) => node.guest).filter(Boolean));
	for (const guest of state.guests ?? []) {
		if (known.has(guest.id)) continue;
		nodes.push({ id: guest.id, kind: 'guest', guest: guest.id, name: guest.name });
	}
	if (state.hasHost && !declared.some((node) => node.kind === 'host')) {
		nodes.push({
			id: 'host',
			kind: 'host',
			name: state.node?.name ?? state.hostName ?? t('HÔTE')
		});
	}
	for (const host of state.hosts ?? []) {
		if (declared.some((node) => node.id === host.id)) continue;
		const source = host.id.slice(0, host.id.indexOf('/'));
		nodes.push({ id: host.id, kind: 'host', name: host.node?.name ?? source.toUpperCase() });
	}
	return nodes;
}

/** @param {LinkConfig} link */
const viewsOf = (link) => link.views ?? [LENS_OF_KIND[link.kind] ?? 'maison'];

/**
 * Débit d'un lien, seulement s'il est mesuré. `caddy.target` additionne les sites dont le service
 * pointe vers la machine visée.
 * @param {LinkConfig} link
 * @param {{ ip: string } | undefined} target
 * @param {GraphState} state
 * @param {string} [part] `.sent` : les seules requêtes, pour une mesure de Caddy.
 * @returns {number | null}
 */
function measureOf(link, target, state, part = '') {
	if (!link.metric) return null;
	const measures = state.measures ?? {};
	if (link.metric !== 'caddy.target') return measures[`${link.metric}${part}`] ?? null;
	if (measures[`caddy.total${part}`] == null || !target?.ip) return null;
	return (state.hosted ?? [])
		.filter((service) => service.ip === target.ip && service.host)
		.reduce((sum, service) => sum + (measures[`caddy.host.${service.host}${part}`] ?? 0), 0);
}

/** Les lecteurs envoient, les clients reçoivent : leurs octets remontent le lien. */
const SERVED = /^(plex|jellyfin|emby|silo|media)\./;

/**
 * Le sens des octets d'un lien, quand il n'est pas celui du lien. Un lien d'accès va de qui se connecte
 * vers qui sert ; ce qu'on y mesure revient surtout en réponse. Les paquets suivent les octets :
 * `forward` du début vers la fin du lien, `back` en retour. Rien quand le lien dit déjà le sens.
 * @param {LinkConfig} link
 * @param {{ ip: string } | undefined} target
 * @param {GraphState} state
 * @param {number | null} rate
 * @returns {{ forward?: number | null, back?: number | null }}
 */
function directionOf(link, target, state, rate) {
	if (rate == null || !link.metric) return {};
	if (SERVED.test(link.metric)) return { forward: 0, back: rate };
	if (!link.metric.startsWith('caddy.')) return {};
	// Caddy compte requêtes et réponses : les requêtes à l'aller, les réponses au retour.
	const sent = measureOf(link, target, state, '.sent');
	return sent == null ? {} : { forward: sent, back: Math.max(0, rate - sent) };
}

/**
 * @param {GraphConfig} graph
 * @param {GraphState} [state]
 * @param {{ detected?: boolean }} [options]
 */
export function buildGraph(graph, state = {}, { detected = false } = {}) {
	const declared = graph.nodes ?? [];
	const nodes = completeNodes(declared, state).map((node) => nodeView(node, state));
	const byId = new Map(nodes.map((node) => [node.id, node]));
	// Un lien peut viser un invité par son numéro, même si un nœud nommé le représente.
	const alias = new Map(declared.flatMap((node) => (node.guest ? [[node.guest, node.id]] : [])));
	/** @param {string} id */
	const resolve = (id) => alias.get(id) ?? id;

	const links = (graph.links ?? []).flatMap((link) => {
		const from = byId.get(resolve(link.from));
		const to = byId.get(resolve(link.to));
		// Un bout inconnu (Proxmox muet, invité supprimé) : rien à dessiner.
		if (!from || !to || from === to) return [];
		const rate = measureOf(link, to, state);
		const metricText = link.metric ? state.metrics?.[link.metric] : null;
		return [
			{
				from: from.id,
				to: to.id,
				kind: link.kind,
				views: viewsOf(link),
				rate,
				...directionOf(link, to, state, rate),
				// Mesuré à zéro : le trait fin et l'absence de paquets le disent déjà.
				text: [link.label, metricText, rate ? formatRate(rate) : ''].filter(Boolean).join(' · '),
				down: from.state === 'down' || to.state === 'down'
			}
		];
	});

	// Ce qui tombe avec une machine ne se limite pas à ce qu'elle héberge : l'hôte emporte ses
	// invités, le proxy coupe l'accès à ce qu'il dessert.
	/** @param {string | null | undefined} ip */
	const hostedAt = (ip) => (ip ? (state.hosted ?? []).filter((service) => service.ip === ip) : []);
	for (const node of nodes) {
		/** @type {typeof nodes} */
		const behind =
			node.kind === 'host'
				? nodes.filter(
						(other) =>
							other.guest &&
							hostOfGuest(other) ===
								(state.hosts?.some((host) => host.id === node.id) ? node.id : null)
					)
				: node.kind === 'proxy'
					? links.flatMap((link) => {
							const to = link.from === node.id ? byId.get(link.to) : undefined;
							return to ? [to] : [];
						})
					: [];
		if (!behind.length) continue;
		const all = [...hostedAt(node.ip), ...new Set(behind.flatMap((other) => hostedAt(other.ip)))];
		node.services = all.length;
		node.impact = worstOf(all);
	}

	const used = new Set(links.flatMap((link) => link.views));
	const lenses = LENSES.filter((lens) => used.has(lens));
	return {
		note: graph.note ?? '',
		detected,
		nodes,
		links,
		lenses: lenses.length > 1 ? [...lenses, 'tout'] : lenses
	};
}

/**
 * Adresse IPv4 d'une machine, depuis la liste de ses interfaces : celle du réseau de l'hôte d'abord,
 * pour ne pas retenir un réseau interne de Docker.
 * @param {string[]} addresses
 * @param {string} [hostIp]
 */
export function pickAddress(addresses, hostIp) {
	const usable = addresses
		.map((address) => address.split('/')[0])
		.filter((address) => /^\d+\.\d+\.\d+\.\d+$/.test(address))
		.filter((address) => !address.startsWith('127.') && !address.startsWith('169.254.'));
	const prefix = hostIp?.split('.').slice(0, 3).join('.');
	return usable.find((address) => prefix && address.startsWith(`${prefix}.`)) ?? usable[0] ?? '';
}

/** @param {string | undefined} url */
export function ipOfUrl(url) {
	try {
		const host = new URL(url ?? '').hostname;
		return /^\d+\.\d+\.\d+\.\d+$/.test(host) ? host : '';
	} catch {
		return '';
	}
}

/**
 * Propose une scène à partir de ce que les sources configurées savent déjà. Rien n'est inventé :
 * une source absente ne donne simplement pas de nœud.
 * @param {{
 *   hasHost?: boolean,
 *   hostIp?: string,
 *   guests?: { id: string, name: string }[],
 *   addresses?: Record<string, string>,
 *   gateway?: string,
 *   box?: { name: string, ip: string } | null,
 *   storages?: { name: string, type: string, server: string, host?: string }[],
 *   tunnel?: { name: string, services: string[] } | null,
 *   caddy?: { ip: string, upstreams: string[], container?: string } | null,
 *   adguardIp?: string,
 *   vpn?: { ip: string, tunnels: { name: string, clients: string[], vpn?: boolean }[] } | null,
 *   cameras?: { ip: string, count: number } | null,
 *   players?: { name: string, metric: string, ip: string }[],
 *   hosted?: { name: string, ip?: string }[],
 *   hosts?: { id: string, ip: string }[],
 *   resolve?: (url: string) => string
 * }} found `hosts` : les autres Proxmox (`otherHost`), leurs invités déjà préfixés dans `guests` et
 * `addresses`, leurs partages marqués de leur `host` dans `storages`. `resolve` : l'IP derrière une adresse, nom de conteneur compris (`places.js`). `caddy.container` :
 * Caddy tourne dans ce conteneur, et n'est donc pas un invité. `players` : les lecteurs (Plex, Jellyfin) et
 * leur machine, où se rattachent leurs flux locaux (`plex.lan`) et distants (`plex.wan`).
 * @returns {{ nodes: NodeConfig[], links: LinkConfig[] }}
 */
export function discoverGraph(found) {
	const { addresses = {}, guests = [], hosted = [] } = found;
	const resolve = found.resolve ?? ((/** @type {string} */ url) => ipOfUrl(url));
	/** @type {NodeConfig[]} */
	const nodes = [];
	/** @type {LinkConfig[]} */
	const links = [];
	const guestByIp = new Map(Object.entries(addresses).map(([id, ip]) => [ip, id]));
	/** @param {string} ip */
	const serviceAt = (ip) => hosted.find((service) => service.ip === ip);
	/** @param {string | undefined} ip */
	const machine = (ip) =>
		!ip
			? null
			: (guestByIp.get(ip) ??
				(ip === found.hostIp ? 'host' : (found.hosts?.find((host) => host.ip === ip)?.id ?? null)));

	const players = (found.players ?? []).flatMap((player) => {
		const to = machine(player.ip);
		return to ? [{ ...player, to }] : [];
	});
	const vpnTunnels = (found.vpn?.tunnels ?? []).filter((tunnel) => tunnel.vpn !== false);
	if (found.tunnel || vpnTunnels.length || found.adguardIp || players.length || found.box) {
		nodes.push({ id: 'internet', kind: 'internet', name: 'INTERNET' });
	}
	// La box, quand une source la lit : entre Internet et la maison, à son nom, sa ligne mesurée dans les
	// deux sens. Sans elle, la passerelle que Proxmox connaît.
	const routerIp = found.gateway || found.box?.ip;
	if (found.box || routerIp) {
		nodes.push({
			id: 'router',
			kind: 'router',
			name: found.box?.name ?? t('ROUTEUR'),
			...(routerIp ? { ip: routerIp } : {})
		});
	}
	if (found.box) {
		links.push({
			from: 'internet',
			to: 'router',
			kind: 'wan',
			label: t('ligne'),
			metric: 'router.down'
		});
		links.push({
			from: 'router',
			to: 'internet',
			kind: 'wan',
			label: t('ligne'),
			metric: 'router.up',
			views: ['sortant']
		});
	}
	if (found.caddy || found.adguardIp || players.length) {
		nodes.push({ id: 'home', kind: 'clients', name: t('MAISON') });
	}

	// Stockage : chaque serveur NFS ou SMB déclaré dans Proxmox.
	/** @type {Map<string, { name: string, type: string, host?: string }[]>} */
	const servers = new Map();
	for (const storage of found.storages ?? []) {
		servers.set(storage.server, [...(servers.get(storage.server) ?? []), storage]);
	}
	/** @type {Map<string, string>} */
	const nasByIp = new Map();
	[...servers].forEach(([server, shares], i) => {
		const id = i ? `nas${i + 1}` : 'nas';
		const service = serviceAt(server);
		nasByIp.set(server, id);
		nodes.push({
			id,
			kind: 'nas',
			name: (service?.name ?? 'NAS').toUpperCase(),
			ip: server,
			// Deux hôtes peuvent nommer pareil deux partages : celui d'un autre porte le nom de sa source.
			volume: shares[0].host
				? `${shares[0].host.slice(0, shares[0].host.indexOf('/'))}/${shares[0].name}`
				: shares[0].name,
			...(service ? { status: `service:${service.name}` } : {})
		});
		// Un lien par hôte qui monte ce serveur, avec ses seuls partages.
		for (const from of new Set(shares.map((share) => share.host ?? 'host'))) {
			if (from === 'host' && !found.hasHost) continue;
			const mine = shares.filter((share) => (share.host ?? 'host') === from);
			const types = [...new Set(mine.map((share) => share.type.toUpperCase()))];
			links.push({
				from,
				to: id,
				kind: 'storage',
				label: `${types.join(' + ')}${mine.length > 1 ? ` ×${mine.length}` : ''}`
			});
		}
	});
	/** @param {string | undefined} ip */
	const target = (ip) => (ip ? (nasByIp.get(ip) ?? machine(ip)) : null);

	if (found.caddy) {
		// Un Caddy en conteneur n'est pas l'invité qui l'héberge : celui-ci reste une cible.
		const { container } = found.caddy;
		const guest = container ? undefined : guestByIp.get(found.caddy.ip);
		nodes.push({
			id: 'proxy',
			kind: 'proxy',
			name: 'CADDY',
			...(container
				? { label: 'Docker', status: `container:${container}` }
				: guest
					? { guest }
					: { ip: found.caddy.ip })
		});
		links.push({ from: 'home', to: 'proxy', kind: 'https', metric: 'caddy.total' });
		const targets = new Set(
			found.caddy.upstreams.map((upstream) => target(resolve(`http://${upstream}`))).filter(Boolean)
		);
		for (const to of targets) {
			if (to && to !== guest) {
				links.push({ from: 'proxy', to, kind: 'https', metric: 'caddy.target' });
			}
		}
	}

	if (found.tunnel) {
		nodes.push({
			id: 'tunnel',
			kind: 'tunnel',
			name: found.tunnel.name,
			status: 'check:Tunnel Cloudflare',
			metric: 'cloudflare.routes'
		});
		links.push({ from: 'internet', to: 'tunnel', kind: 'tunnel' });
		const proxyIp = found.caddy?.ip;
		const proxyContainer = found.caddy?.container;
		/** @type {Map<string, number>} */
		const counts = new Map();
		for (const service of found.tunnel.services) {
			const ip = resolve(service);
			// Un Caddy en conteneur partage l'IP de son hôte : seul son nom dit qu'une route passe par lui.
			const viaProxy = proxyContainer
				? hostOfUrl(service) === proxyContainer.toLowerCase()
				: Boolean(ip) && ip === proxyIp;
			const to = viaProxy ? 'proxy' : target(ip);
			if (to) counts.set(to, (counts.get(to) ?? 0) + 1);
		}
		for (const [to, count] of counts) {
			links.push({
				from: 'tunnel',
				to,
				kind: 'tunnel',
				label: `${count} route${count > 1 ? 's' : ''}`
			});
		}
	}

	if (found.adguardIp) {
		const guest = guestByIp.get(found.adguardIp);
		nodes.push({
			id: 'dns',
			kind: 'dns',
			name: 'ADGUARD',
			status: 'check:AdGuard',
			metric: 'adguard.blocked',
			...(guest ? { guest } : { ip: found.adguardIp })
		});
		// Le DNS répond à une question, il ne transporte pas le trafic : il reste hors du chemin.
		links.push({ from: 'home', to: 'dns', kind: 'dns', label: t('résolution') });
		links.push({
			from: 'dns',
			to: 'internet',
			kind: 'dns',
			label: t('amont'),
			views: ['sortant']
		});
	}

	if (found.vpn && vpnTunnels.length) {
		const from = machine(found.vpn.ip);
		// Un nœud par tunnel : c'est lui qu'on sait mesurer, et plusieurs clients s'y partagent le débit.
		for (const { name } of vpnTunnels) {
			const id = `vpn-${name.toLowerCase()}`;
			const down = `docker.${name}.down`;
			const up = `docker.${name}.up`;
			nodes.push({ id, kind: 'vpn', name: name.toUpperCase(), metric: `docker.${name}.clients` });
			if (from) {
				links.push({ from, to: id, kind: 'vpn', metric: up });
				links.push({ from: id, to: from, kind: 'vpn', metric: down, views: ['entrant'] });
			}
			links.push({ from: id, to: 'internet', kind: 'vpn', metric: up });
			links.push({ from: 'internet', to: id, kind: 'vpn', metric: down, views: ['entrant'] });
		}
	}

	if (found.cameras?.count) {
		nodes.push({
			id: 'cams',
			kind: 'device',
			name: found.cameras.count > 1 ? t('CAMÉRAS ×{n}', { n: found.cameras.count }) : t('CAMÉRA')
		});
		const to = machine(found.cameras.ip);
		if (to) links.push({ from: 'cams', to, kind: 'rtsp', label: 'frigate' });
	}

	// Les flux d'un lecteur, mesurés par lui-même : ceux de la maison, et ceux qui partent sur Internet.
	// Un long flux vidéo ne se voit pas chez Caddy, qui ne compte une réponse qu'une fois finie.
	for (const { name, metric, to } of players) {
		const label = name.toLowerCase();
		const local = {
			from: 'home',
			to,
			kind: 'http',
			label: `${label} local`,
			metric: `${metric}.lan`
		};
		const remote = {
			from: 'internet',
			to,
			kind: 'https',
			label: t('{label} distant', { label }),
			metric: `${metric}.wan`
		};
		// Deux lecteurs sur la même machine : un seul trait par nature, qui additionne leurs débits.
		for (const link of [local, remote]) {
			const twin = links.find((other) => linkKey(other) === linkKey(link));
			if (!twin) links.push(link);
			else if (twin.metric !== link.metric) {
				const side = link === local ? 'lan' : 'wan';
				Object.assign(twin, {
					metric: `media.${side}`,
					label: link === local ? t('lecture locale') : t('lecture distante')
				});
			}
		}
	}

	const broker = guests.find((guest) => /mqtt|mosquitto/i.test(guest.name));
	if (broker) nodes.push({ id: 'mqtt', kind: 'broker', name: 'MOSQUITTO', guest: broker.id });

	return { nodes, links };
}

/**
 * Clé d'un lien : un même couple peut porter deux natures (NFS et sauvegarde).
 * @param {{ from: string, to: string, kind: string }} link
 */
const linkKey = (link) => `${link.from}|${link.to}|${link.kind}`;

/**
 * Ce que la détection apporte de neuf par rapport à la config, avec les identifiants de la config.
 * @param {GraphConfig} declared
 * @param {{ nodes: NodeConfig[], links: LinkConfig[] }} found
 */
export function diffGraph(declared, found) {
	const nodes = declared.nodes ?? [];
	/**
	 * Le même équipement sous un autre identifiant : par invité, par adresse, ou seul de son espèce.
	 * @param {NodeConfig} node
	 */
	const twin = (node) =>
		nodes.find(
			(other) =>
				other.id === node.id ||
				(node.guest && other.guest === node.guest) ||
				(node.ip && other.ip === node.ip) ||
				(other.kind === node.kind &&
					['internet', 'clients', 'router', 'tunnel'].includes(node.kind))
		);
	/** @type {Map<string, string>} */
	const rename = new Map();
	const fresh = found.nodes.filter((node) => {
		const known = twin(node);
		if (known) rename.set(node.id, known.id);
		return !known;
	});
	const guestAlias = new Map(nodes.flatMap((node) => (node.guest ? [[node.guest, node.id]] : [])));
	/** @param {string} id */
	const canonical = (id) => rename.get(id) ?? guestAlias.get(id) ?? id;
	const present = new Set(
		(declared.links ?? []).map((link) =>
			linkKey({ ...link, from: canonical(link.from), to: canonical(link.to) })
		)
	);
	const links = found.links
		.map((link) => ({ ...link, from: canonical(link.from), to: canonical(link.to) }))
		.filter((link) => !present.has(linkKey(link)));
	return { nodes: fresh, links };
}
