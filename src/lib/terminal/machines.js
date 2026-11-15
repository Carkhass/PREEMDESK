import { providerInstances } from '#lib/config/instances.js';

/**
 * Les machines que Preemdesk connaît déjà, proposées sous le shell : un clic colle la commande, sans
 * l'exécuter. L'utilisateur la corrige si besoin (un autre compte que root, un alias de
 * `~/.ssh/config`), puis la lance.
 */

/** Les services qui désignent une machine où l'on peut se connecter : leur hôte, et ce qu'il est. */
const MACHINE_KINDS = /** @type {Record<string, string>} */ ({
	proxmox: 'nœud Proxmox',
	portainer: 'hôte Docker',
	unraid: 'Unraid'
});

/**
 * L'hôte d'une adresse, sans crochets IPv6 ; `null` si elle n'en a pas.
 * @param {unknown} url
 */
function hostOf(url) {
	try {
		const host = new URL(String(url)).hostname.replace(/^\[|\]$/g, '');
		return host || null;
	} catch {
		return null;
	}
}

/**
 * @param {Record<string, any> | undefined} providers La section `providers` de la config.
 * @returns {{ name: string, role: string, command: string }[]}
 */
export function machinesOf(providers) {
	/** @type {Set<string>} */
	const seen = new Set();
	return providerInstances(providers).flatMap(({ name, kind, config }) => {
		const role = MACHINE_KINDS[kind];
		const host = role ? hostOf(config.url) : null;
		if (!role || !host || seen.has(host)) return [];
		seen.add(host);
		// Un nœud Proxmox a son nom ; les autres, celui de leur source.
		const label = String(kind === 'proxmox' && config.node ? config.node : name).toUpperCase();
		return [{ name: label, role, command: `ssh root@${host}` }];
	});
}
