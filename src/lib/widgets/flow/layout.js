/**
 * Place les nœuds d'une vue en colonnes, en suivant le sens des liens. Rien n'est à déclarer :
 * un homelab de 3 ou de 30 machines obtient le même type de schéma.
 *
 * @typedef {{ id: string, kind: string }} LayoutNode
 * @typedef {{ from: string, to: string, views?: string[] }} LayoutLink
 */

const SWEEPS = 4;
/** Le DNS répond à une question, il n'est pas sur le chemin : on le garde en marge, en bas. */
const MARGIN_KINDS = ['dns'];

/**
 * Liens d'une vue.
 * @template {LayoutLink} T
 * @param {T[]} links
 * @param {string} lens
 * @returns {T[]}
 */
export function lensLinks(links, lens) {
	return lens === 'tout' ? links : links.filter((link) => link.views?.includes(lens));
}

/**
 * Tout ce qui va sur Internet passe par la box : quand sa ligne est déclarée (lien `wan`), les autres
 * liens qui touchent Internet s'arrêtent à elle. Elle se place ainsi entre Internet et le reste, au
 * lieu de pendre à côté. Chaque lien garde sa mesure ; la ligne, elle, porte le total.
 * @template {LayoutLink & { kind?: string }} T
 * @param {LayoutNode[]} nodes
 * @param {T[]} links
 * @returns {T[]}
 */
export function throughBox(nodes, links) {
	const outside = new Set(nodes.filter((node) => node.kind === 'internet').map((node) => node.id));
	const line = links.find(
		(link) => link.kind === 'wan' && (outside.has(link.from) || outside.has(link.to))
	);
	if (!line) return links;
	const box = outside.has(line.from) ? line.to : line.from;
	return links.map((link) => {
		if (link.kind === 'wan' || link.from === box || link.to === box) return link;
		if (outside.has(link.from)) return { ...link, from: box };
		if (outside.has(link.to)) return { ...link, to: box };
		return link;
	});
}

/**
 * Colonne de chaque nœud : le plus long chemin depuis une source. Un lien qui reviendrait en
 * arrière ne compte pas : il ferait une boucle.
 * @param {string[]} ids
 * @param {LayoutLink[]} links
 * @returns {Map<string, number>}
 */
function ranks(ids, links) {
	/** @type {Map<string, string[]>} */
	const next = new Map(ids.map((id) => [id, []]));
	for (const link of links) next.get(link.from)?.push(link.to);

	const hasParent = new Set(links.map((link) => link.to));
	const roots = ids.filter((id) => !hasParent.has(id));
	/** @type {Set<string>} */
	const done = new Set();
	/** @type {Set<string>} */
	const path = new Set();
	/** @type {string[]} */
	const order = [];
	/** @type {Set<string>} */
	const backward = new Set();

	/** @param {string} id */
	const visit = (id) => {
		if (done.has(id)) return;
		path.add(id);
		for (const to of next.get(id) ?? []) {
			if (path.has(to)) backward.add(`${id}|${to}`);
			else visit(to);
		}
		path.delete(id);
		done.add(id);
		order.push(id);
	};
	for (const id of [...roots, ...ids]) visit(id);

	const rank = new Map(ids.map((id) => [id, 0]));
	for (const id of order.reverse()) {
		for (const to of next.get(id) ?? []) {
			if (backward.has(`${id}|${to}`)) continue;
			rank.set(to, Math.max(rank.get(to) ?? 0, (rank.get(id) ?? 0) + 1));
		}
	}
	return rank;
}

/**
 * @param {LayoutNode[]} nodes Tous les nœuds du graphe ; seuls ceux de ces liens sont placés.
 * @param {LayoutLink[]} links Liens de la vue.
 * @returns {string[][]} Identifiants, colonne par colonne, de haut en bas.
 */
export function layoutColumns(nodes, links) {
	const used = new Set(links.flatMap((link) => [link.from, link.to]));
	const placed = nodes.filter((node) => used.has(node.id));
	const ids = placed.map((node) => node.id);
	const kinds = new Map(placed.map((node) => [node.id, node.kind]));
	const rank = ranks(ids, links);

	const count = Math.max(0, ...rank.values()) + 1;
	/** @type {string[][]} */
	const columns = Array.from({ length: ids.length ? count : 0 }, () => []);
	for (const id of ids) columns[rank.get(id) ?? 0].push(id);

	/** @param {string} id */
	const neighbours = (id) =>
		links.flatMap((link) => (link.from === id ? [link.to] : link.to === id ? [link.from] : []));

	/** Rang vertical dans sa colonne, ramené entre 0 et 1 : les colonnes n'ont pas la même taille. */
	const position = () => {
		/** @type {Map<string, number>} */
		const at = new Map();
		for (const column of columns) {
			column.forEach((id, i) => at.set(id, (i + 0.5) / column.length));
		}
		return at;
	};

	/** La marge n'attend pas la fin : les voisins du DNS doivent le savoir en bas. */
	const keepMargin = () => {
		for (const column of columns) {
			column.sort(
				(a, b) =>
					Number(MARGIN_KINDS.includes(kinds.get(a) ?? '')) -
					Number(MARGIN_KINDS.includes(kinds.get(b) ?? ''))
			);
		}
	};
	keepMargin();

	// Chaque nœud se rapproche de ses voisins : les liens se croisent moins.
	for (let sweep = 0; sweep < SWEEPS; sweep += 1) {
		const at = position();
		for (const column of sweep % 2 ? [...columns].reverse() : columns) {
			const wanted = new Map(
				column.map((id, i) => {
					const around = neighbours(id).map((other) => at.get(other) ?? 0.5);
					const mean = around.length
						? around.reduce((sum, value) => sum + value, 0) / around.length
						: (i + 0.5) / column.length;
					return [id, mean];
				})
			);
			column.sort((a, b) => (wanted.get(a) ?? 0) - (wanted.get(b) ?? 0));
		}
		keepMargin();
	}
	return columns;
}
