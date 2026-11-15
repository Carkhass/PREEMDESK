/**
 * Où tourne un service. Son adresse le dit de deux façons, qui se valent :
 *
 * - par une IP et un port publié (`http://192.168.1.20:8989`) : l'IP est celle de la machine ;
 * - par le nom d'un conteneur (`http://sonarr:8989`), quand Preemdesk partage le réseau Docker des
 *   services et que leurs ports restent fermés, derrière un reverse proxy. Le port est alors celui du
 *   conteneur ; on ne s'en sert pas pour le retrouver, son nom suffit. La machine est l'hôte Docker
 *   qui le fait tourner.
 *
 * Une adresse de reverse proxy (`https://sonarr.example.org`) ne dit pas où tourne le service : le
 * nom du service, ou `container:` dans le YAML, le retrouvent.
 */

/**
 * L'hôte d'une adresse, en minuscules, sans crochets IPv6 ; `''` si elle n'en a pas. Accepte aussi
 * `hôte:port` sans protocole (les upstreams de Caddy).
 * @param {unknown} url
 */
export function hostOfUrl(url) {
	try {
		return new URL(withScheme(url)).hostname.replace(/^\[|\]$/g, '').toLowerCase();
	} catch {
		return '';
	}
}

/** @param {unknown} url */
const withScheme = (url) => {
	const text = String(url ?? '');
	return /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `http://${text}`;
};

/**
 * L'IPv4 d'une adresse, si son hôte en est une (comme `ipOfUrl` de `graph.js`, qui importe ce module).
 * @param {unknown} url
 */
const ipOf = (url) => {
	const host = hostOfUrl(url);
	return /^\d+\.\d+\.\d+\.\d+$/.test(host) ? host : '';
};

/**
 * Le conteneur qu'une adresse nomme, parmi ceux que Portainer connaît.
 * @template {{ name: string }} C
 * @param {unknown} url
 * @param {C[] | null | undefined} containers
 * @returns {C | undefined}
 */
export function containerOfUrl(url, containers) {
	const host = hostOfUrl(url);
	if (!host || host.includes('.') || host.includes(':')) return undefined;
	return (containers ?? []).find((container) => container.name.toLowerCase() === host);
}

/** Sonarr, sonarr et son-arr sont le même nom. */
const norm = (/** @type {unknown} */ name) =>
	String(name)
		.toLowerCase()
		.replace(/[^a-z0-9]/g, '');

/**
 * L'IP de l'hôte Docker : celle de l'adresse de Portainer, sinon celle de l'invité Proxmox qui porte
 * le nom de l'hôte. Docker donne ce nom (`docker info`), et un LXC ou une VM s'appelle par défaut
 * comme son invité. `''` si rien ne le dit.
 * @param {{
 *   portainerUrl?: string,
 *   hosts?: { name: string }[] | null,
 *   guests?: { id: string, name: string }[] | null,
 *   addresses?: Record<string, string>
 * }} known
 */
export function dockerHostIp({ portainerUrl, hosts, guests, addresses = {} }) {
	const own = portainerUrl ? ipOf(portainerUrl) : '';
	if (own) return own;
	for (const host of hosts ?? []) {
		const guest = (guests ?? []).find((g) => host.name && norm(g.name) === norm(host.name));
		if (guest && addresses[guest.id]) return addresses[guest.id];
	}
	return '';
}

/**
 * L'IP derrière une adresse : la sienne, ou celle de l'hôte Docker si elle nomme l'un de ses
 * conteneurs. `''` sinon (un nom de domaine, un conteneur inconnu).
 * @param {{ dockerIp?: string, containers?: { name: string }[] | null }} docker
 * @returns {(url: unknown) => string}
 */
export function placeResolver({ dockerIp = '', containers }) {
	return (url) => {
		const ip = ipOf(url);
		if (ip) return ip;
		return dockerIp && containerOfUrl(url, containers) ? dockerIp : '';
	};
}
