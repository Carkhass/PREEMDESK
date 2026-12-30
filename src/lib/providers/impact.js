/**
 * Ce qui tombe avec quoi. Chaque maillon connaît celui qui le porte (`parent`) : l'invité porte ses
 * conteneurs, un conteneur qui prête son réseau porte ses clients, un conteneur porte la tuile qu'il sert.
 * Une panne dont aucun parent n'est tombé est une racine : un incident, avec le chemin qui la porte et
 * tout ce qui dépend d'elle. Une panne sous une autre n'en fait pas un second : « une panne, une alerte ».
 * @typedef {'host' | 'guest' | 'container' | 'service' | 'mount'} LinkKind
 * @typedef {{ id: string, name: string, kind: LinkKind, parent?: string, parents?: string[], down?: boolean, reason?: string, severity?: import('#lib/sources/common.js').Severity }} Link
 * @typedef {{ name: string, kind: LinkKind, down: boolean, container?: string }} Touched `container` : pour une tuile, le conteneur touché qui la porte, compté avec elle.
 * @typedef {{ root: { name: string, kind: LinkKind, reason?: string }, path: { name: string, kind: LinkKind }[], touched: Touched[], severity?: import('#lib/sources/common.js').Severity }} Incident
 */

const SEV_RANK = { info: 0, warning: 1, critical: 2 };
/** Gravité d'un maillon : `service` vaut `warning` par défaut (comme alerts.js), les autres `critical`. @param {Link} link @returns {import('#lib/sources/common.js').Severity} */
const linkSeverity = (link) => link.severity ?? (link.kind === 'service' ? 'warning' : 'critical');

/** Les parents d'un maillon (un ou plusieurs, sans doublon). @param {Link} link */
export const parentsOf = (link) =>
	link.parents?.length ? link.parents : link.parent ? [link.parent] : [];

/**
 * @param {Link[]} links
 * @returns {Incident[]}
 */
export function impactChain(links) {
	const byId = new Map(links.map((link) => [link.id, link]));
	/** @type {Map<string, Link[]>} */
	const children = new Map();
	for (const link of links) {
		for (const parent of parentsOf(link)) {
			if (!byId.has(parent)) continue;
			children.set(parent, [...(children.get(parent) ?? []), link]);
		}
	}
	/** Chemin principal (parent premier), du plus haut au plus proche ; un cycle s'arrête là où il boucle. @param {Link} link */
	const primaryPath = (link) => {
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
	/** Un ancêtre quelconque (tous parents confondus) est-il tombé ? @param {Link} link */
	const hasDownAncestor = (link) => {
		const seen = new Set([link.id]);
		const queue = [...parentsOf(link)];
		while (queue.length) {
			const id = /** @type {string} */ (queue.shift());
			if (seen.has(id)) continue;
			seen.add(id);
			const node = byId.get(id);
			if (!node) continue;
			if (node.down) return true;
			queue.push(...parentsOf(node));
		}
		return false;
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
	/**
	 * Ce qu'une racine touche, chaque chose une fois : un conteneur et la tuile qu'il sert sont le même service. La
	 * tuile reste, avec sa panne ou celle du conteneur ; un conteneur sans tuile compte pour lui-même.
	 * @param {Link} root
	 * @returns {Touched[]}
	 */
	const touchedBy = (root) => {
		const found = descendants(root);
		const containers = new Set(found.filter((link) => link.kind === 'container'));
		/** @type {Map<Link, Link>} */
		const carriers = new Map();
		for (const link of found) {
			if (link.kind !== 'service') continue;
			const carrier = parentsOf(link)
				.map((id) => byId.get(id))
				.find((parent) => parent && containers.has(parent));
			if (carrier) carriers.set(link, carrier);
		}
		const shown = new Set(carriers.values());
		return found
			.filter((link) => !shown.has(link))
			.map((link) => {
				const carrier = carriers.get(link);
				return {
					name: link.name,
					kind: link.kind,
					down: Boolean(link.down || carrier?.down),
					...(carrier ? { container: carrier.name } : {})
				};
			});
	};
	return (
		links
			.filter((link) => {
				if (!link.down || hasDownAncestor(link)) return false;
				// Une racine de gravité `info` seule ne crée pas d'incident ; elle reste affichée
				// si elle entraîne la panne d'un maillon plus grave (`warning` ou `critical`).
				if (link.severity === 'info') {
					return descendants(link).some((child) => child.down && linkSeverity(child) !== 'info');
				}
				return true;
			})
			.map((root) => {
				const downNodes = [root, ...descendants(root).filter((child) => child.down)];
				const severity = downNodes.reduce((worst, node) => {
					const cur = linkSeverity(node);
					return SEV_RANK[cur] > SEV_RANK[worst] ? cur : worst;
				}, /** @type {import('#lib/sources/common.js').Severity} */ ('info'));
				return {
					root: {
						name: root.name,
						kind: root.kind,
						...(root.reason ? { reason: root.reason } : {})
					},
					path: primaryPath(root).map(({ name, kind }) => ({ name, kind })),
					touched: touchedBy(root),
					severity
				};
			})
			// Ce qui emporte le plus d'abord (critique avant avertissement).
			.sort(
				(a, b) =>
					SEV_RANK[b.severity ?? 'critical'] - SEV_RANK[a.severity ?? 'critical'] ||
					b.touched.length - a.touched.length
			)
	);
}
