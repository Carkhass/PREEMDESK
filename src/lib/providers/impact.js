/**
 * Ce qui tombe avec quoi. Chaque maillon connaît celui qui le porte (`parent`) : l'invité porte ses
 * conteneurs, un conteneur qui prête son réseau porte ses clients, un conteneur porte la tuile qu'il sert.
 * Une panne dont aucun parent n'est tombé est une racine : un incident, avec le chemin qui la porte et
 * tout ce qui dépend d'elle. Une panne sous une autre n'en fait pas un second : « une panne, une alerte ».
 * @typedef {'host' | 'guest' | 'container' | 'service'} LinkKind
 * @typedef {{ id: string, name: string, kind: LinkKind, parent?: string, down?: boolean, reason?: string }} Link
 * @typedef {{ name: string, kind: LinkKind, down: boolean }} Touched
 * @typedef {{ root: { name: string, kind: LinkKind, reason?: string }, path: { name: string, kind: LinkKind }[], touched: Touched[] }} Incident
 */

/**
 * @param {Link[]} links
 * @returns {Incident[]}
 */
export function impactChain(links) {
	const byId = new Map(links.map((link) => [link.id, link]));
	/** @type {Map<string, Link[]>} */
	const children = new Map();
	for (const link of links) {
		if (!link.parent || !byId.has(link.parent)) continue;
		children.set(link.parent, [...(children.get(link.parent) ?? []), link]);
	}
	/** Les parents d'un maillon, du plus haut au plus proche ; un cycle s'arrête là où il boucle. @param {Link} link */
	const ancestors = (link) => {
		/** @type {Link[]} */
		const up = [];
		const seen = new Set([link.id]);
		let parent = link.parent ? byId.get(link.parent) : undefined;
		while (parent && !seen.has(parent.id)) {
			seen.add(parent.id);
			up.unshift(parent);
			parent = parent.parent ? byId.get(parent.parent) : undefined;
		}
		return up;
	};
	/** Tout ce qui dépend d'un maillon, en largeur : les plus proches d'abord. @param {Link} link */
	const descendants = (link) => {
		/** @type {Link[]} */
		const found = [];
		const seen = new Set([link.id]);
		const queue = [...(children.get(link.id) ?? [])];
		while (queue.length) {
			const next = /** @type {Link} */ (queue.shift());
			if (seen.has(next.id)) continue;
			seen.add(next.id);
			found.push(next);
			queue.push(...(children.get(next.id) ?? []));
		}
		return found;
	};
	return (
		links
			.filter((link) => link.down && !ancestors(link).some((parent) => parent.down))
			.map((root) => ({
				root: { name: root.name, kind: root.kind, ...(root.reason ? { reason: root.reason } : {}) },
				path: ancestors(root).map(({ name, kind }) => ({ name, kind })),
				touched: descendants(root).map(({ name, kind, down }) => ({
					name,
					kind,
					down: Boolean(down)
				}))
			}))
			// Ce qui emporte le plus d'abord.
			.sort((a, b) => b.touched.length - a.touched.length)
	);
}
