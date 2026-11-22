import { configWidgets } from '#lib/config/instances.js';

/**
 * Une interface du bloc INTERFACES de la carte Débit : la sortie d'une source (`proxmox`, `freebox`), ou
 * une interface d'une machine Node Exporter (`atelier:eno1`). Le nom de la source suit la règle de `providers`.
 */
export const INTERFACE_ID = /^[a-z0-9][a-z0-9-]{0,31}(?::[A-Za-z0-9_.@-]{1,32})?$/;
/** Chacune est relevée deux fois par minute : une douzaine suffit à une carte. */
export const MAX_INTERFACES = 12;
/** Les mesures gardées pour une interface, en octets par seconde. */
export const INTERFACE_MEASURES = ['down', 'up'];

/**
 * @param {unknown} id
 * @returns {{ source: string, device: string } | null}
 */
export function parseInterface(id) {
	if (typeof id !== 'string' || !INTERFACE_ID.test(id)) return null;
	const [source, device = ''] = id.split(':');
	return { source, device };
}

/**
 * Les interfaces qu'une carte nomme (`options.interfaces`), sans doublon ni identifiant invalide.
 * @param {any} options
 * @returns {string[]}
 */
export function interfacesOf(options) {
	const list = Array.isArray(options?.interfaces) ? options.interfaces : [];
	return [...new Set(list.filter((/** @type {unknown} */ id) => parseInterface(id)))].slice(
		0,
		MAX_INTERFACES
	);
}

/**
 * Celles que les cartes Débit de toute la config nomment : le serveur relève celles-là, page fermée aussi.
 * @param {any} config
 * @returns {string[]}
 */
export function speedInterfacesOf(config) {
	const named = configWidgets(config)
		.filter((/** @type {any} */ widget) => widget.type === 'speed')
		.flatMap((/** @type {any} */ widget) => interfacesOf(widget.options));
	return [...new Set(named)].slice(0, MAX_INTERFACES * 2);
}

/** Le nom de son historique, dans `history/` : `net-atelier_eno1.json`. @param {string} id */
export const interfaceHistoryId = (id) => `net-${id.replace(':', '_')}`;
