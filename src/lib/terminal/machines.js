import { isIP } from 'node:net';
import { providerInstances } from '#lib/config/instances.js';
import { SOURCES } from '#lib/sources/index.js';

/**
 * Les machines que Preemdesk connaît déjà, proposées sous le shell : un clic colle la commande, sans
 * l'exécuter. L'utilisateur la corrige si besoin (un autre compte que root, un alias de
 * `~/.ssh/config`), puis la lance.
 */

/** Les services qui désignent une machine où l'on peut se connecter (`machine` dans leur fiche). */
const MACHINE_KINDS = /** @type {Record<string, string>} */ (
	Object.fromEntries(
		SOURCES.filter((source) => source.machine).map((source) => [source.id, source.machine])
	)
);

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
 * L'hôte où se connecter. Portainer joint par son nom de conteneur (`https://portainer:9443`, réseau
 * Docker sans port publié) ne désigne pas l'hôte Docker mais son conteneur : on prend l'IP de l'hôte
 * retrouvée par ailleurs, et sans elle, pas de bouton.
 * @param {string} kind
 * @param {string | null} host
 * @param {string} dockerHost
 */
function machineHost(kind, host, dockerHost) {
	if (kind === 'docker' && !host) return dockerHost || null;
	if ((kind !== 'portainer' && kind !== 'docker') || !host || isIP(host)) return host;
	if (dockerHost) return dockerHost;
	return host.includes('.') ? host : null;
}

/**
 * @param {Record<string, any> | undefined} providers La section `providers` de la config.
 * @param {{ dockerHost?: string }} [known] L'IP de l'hôte Docker, si on la connaît (`places.js`).
 * @returns {{ name: string, role: string, command: string }[]}
 */
export function machinesOf(providers, { dockerHost = '' } = {}) {
	/** @type {Set<string>} */
	const seen = new Set();
	return providerInstances(providers).flatMap(({ name, kind, config }) => {
		const role = MACHINE_KINDS[kind];
		const host = role ? machineHost(kind, hostOf(config.url), dockerHost) : null;
		if (!role || !host || seen.has(host)) return [];
		seen.add(host);
		// Un nœud Proxmox a son nom ; les autres, celui de leur source.
		const label = String(kind === 'proxmox' && config.node ? config.node : name).toUpperCase();
		return [{ name: label, role, command: `ssh root@${host}` }];
	});
}

/**
 * Le nom de l'invite du journal (`preemdesk@…`) : le nœud de la première source Proxmox, quel que soit
 * son nom ; sans Proxmox, le titre du tableau de bord en minuscules (`MY//HOMELAB` → `my-homelab`).
 * @param {any} config
 */
export function promptHost(config) {
	const node = providerInstances(config.providers).find(
		(source) => source.kind === 'proxmox' && source.config.node
	)?.config.node;
	if (node) return String(node);
	const title = String(config.title ?? '')
		.toLowerCase()
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '');
	return title || 'homelab';
}
