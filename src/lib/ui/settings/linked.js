/**
 * Une API et sa tuile de Services vont ensemble par le nom que l'ajout d'une API donne à la tuile :
 * « Pi-hole » pour la source `pihole`, « Proxmox 2 » pour `proxmox-2`. Retirer l'une propose de
 * retirer l'autre.
 * @typedef {{ group: string, items: Record<string, any>[] }[]} Groups
 */

/**
 * @param {string} catalogueName Le nom du service dans le catalogue (`sources.js`).
 * @param {string} id Le nom de la source sous `providers`.
 * @param {string} kind Son service.
 */
export const tileNameOf = (catalogueName, id, kind) =>
	catalogueName + (id !== kind ? ` ${id.split('-').at(-1)}` : '');

/** @param {unknown} name */
const plain = (name) =>
	String(name ?? '')
		.trim()
		.toLowerCase();

/**
 * La tuile qui porte ce nom, ou `null`.
 * @param {Groups} groups
 * @param {string} name
 */
export function tileNamed(groups, name) {
	for (const group of groups) {
		const item = group.items.find((other) => plain(other.name) === plain(name));
		if (item) return item;
	}
	return null;
}

/**
 * La source configurée d'une tuile, ou `null`.
 * @template {{ id: string, kind: string, configured: boolean }} State
 * @param {State[]} states
 * @param {(kind: string) => { name: string } | undefined} catalogue
 * @param {string} tileName
 * @returns {State | null}
 */
export function sourceOfTile(states, catalogue, tileName) {
	return (
		states.find((state) => {
			const name = catalogue(state.kind)?.name;
			return (
				state.configured &&
				name &&
				plain(tileNameOf(name, state.id, state.kind)) === plain(tileName)
			);
		}) ?? null
	);
}

/**
 * La liste des services sans cette tuile, prête à écrire.
 * @param {Groups} groups
 * @param {string} name
 * @returns {Groups}
 */
export function groupsWithout(groups, name) {
	return groups.map((group) => ({
		group: group.group,
		items: group.items
			.filter((other) => other.name !== name)
			.map(({ severity: _severity, ...other }) => ({ ...other, was: other.name }))
	}));
}
