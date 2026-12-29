import { configWidgets } from '#lib/config/instances.js';

/**
 * Une machine de la carte Ressources : le nœud d'une source (`proxmox`), ou un de ses invités par son
 * numéro (`proxmox/101`). Le nom de la source suit la même règle que dans `providers`.
 */
export const MACHINE_ID = /^[a-z0-9][a-z0-9-]{0,31}(?:\/\d{1,9})?$/;
/** Assez pour un homelab, pas assez pour faire tomber Proxmox sous les requêtes. */
export const MAX_MACHINES = 30;

/**
 * @param {unknown} id
 * @returns {{ source: string, vmid: string } | null}
 */
export function parseMachine(id) {
	if (typeof id !== 'string' || !MACHINE_ID.test(id)) return null;
	const [source, vmid = ''] = id.split('/');
	return { source, vmid };
}

/**
 * Les machines qu'une carte nomme (`options.machines`), sans doublon ni identifiant invalide.
 * @param {any} options
 * @returns {string[]}
 */
export function machinesOf(options) {
	const list = Array.isArray(options?.machines) ? options.machines : [];
	return [...new Set(list.filter((/** @type {unknown} */ id) => parseMachine(id)))].slice(
		0,
		MAX_MACHINES
	);
}

/**
 * Les machines que les cartes Ressources de toute la config nomment : le serveur relève celles-là.
 * @param {any} config
 * @returns {string[]}
 */
export function trafficMachinesOf(config) {
	const named = configWidgets(config)
		.filter((/** @type {any} */ widget) => widget.type === 'traffic')
		.flatMap((/** @type {any} */ widget) => machinesOf(widget.options));
	return [...new Set(named)].slice(0, MAX_MACHINES);
}

/**
 * Les machines à cocher : un invité de cluster déjà choisi par un autre nœud (`twins`) garde l'identifiant écrit
 * sur la carte, pour rester coché et se décocher.
 * @param {any[]} choices
 * @param {string[]} chosen
 * @returns {any[]}
 */
export const offeredMachines = (choices, chosen) =>
	choices.flatMap((item) => {
		const written = [item.id, ...(item.twins ?? [])].filter((id) => chosen.includes(id));
		return (written.length ? written : [item.id]).map((id) => ({ ...item, id }));
	});

/**
 * Ce qu'une carte affiche, dans l'ordre choisi : les machines qu'elle nomme, sinon le nœud par défaut.
 * Une machine sans relevé (supprimée, ou pas encore lue) garde sa ligne, marquée absente.
 * @param {any} data
 * @param {string[]} chosen
 * @returns {any[]}
 */
export function shownMachines(data, chosen) {
	const list = /** @type {any[]} */ (data?.machines ?? []);
	if (!chosen.length) {
		const first = list.find((machine) => machine.id === data?.default) ?? list[0];
		return first ? [first] : [];
	}
	return chosen.map(
		(id) =>
			list.find((machine) => machine.id === id) ?? {
				id,
				name: id.toUpperCase(),
				missing: true
			}
	);
}
