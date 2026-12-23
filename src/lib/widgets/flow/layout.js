/**
 * Place les nœuds d'une vue en colonnes, en suivant le sens des liens. Rien n'est à déclarer :
 * un homelab de 3 ou de 30 machines obtient le même type de schéma.
 *
 * @typedef {{ id: string, kind: string, guest?: string }} LayoutNode
 * @typedef {{ from: string, to: string, views?: string[] }} LayoutLink
 */

import { formatRate } from '#lib/format.js';
import { hostOfGuest } from '#lib/providers/graph.js';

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
	const rank = ranks(ids, links);

	const count = Math.max(0, ...rank.values()) + 1;
	/** @type {string[][]} */
	const columns = Array.from({ length: ids.length ? count : 0 }, () => []);
	for (const id of ids) columns[rank.get(id) ?? 0].push(id);
	return untangle(columns, links, new Map(placed.map((node) => [node.id, node.kind])));
}

/**
 * Ordonne chaque colonne pour que les liens se croisent moins, le DNS en bas.
 * @param {string[][]} columns
 * @param {LayoutLink[]} links
 * @param {Map<string, string>} kinds
 */
function untangle(columns, links, kinds) {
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

/**
 * Colonnes trop hautes pour la scène : elles passent sur deux rangs en quinconce, tant que la largeur
 * le permet, la plus débordante d'abord. Chaque bloc du second rang tombe entre deux blocs du premier :
 * ses liens passent dans l'écart.
 * @param {{ count: number, block: number }[]} columns Le nombre de blocs de chaque colonne et la hauteur du plus haut.
 * @param {{ height: number, width: number, gap: number, columnGap: number, narrowest: number }} room En px :
 *   la scène, l'écart entre deux blocs, entre deux colonnes, et la largeur sous laquelle un bloc ne descend pas.
 * @returns {Set<number>} Les colonnes à dédoubler.
 */
export function staggerColumns(columns, { height, width, gap, columnGap, narrowest }) {
	// Une scène sans taille, sur un desk masqué : rien à décider.
	if (!height || !width) return new Set();
	const over = columns
		.map(({ count, block }, index) => ({
			index,
			count,
			excess: count * (block + gap) - gap - height
		}))
		.filter((column) => column.count > 1 && column.excess > 0)
		.sort((a, b) => b.excess - a.excess);
	const chosen = new Set();
	let used = columns.length * narrowest + (columns.length - 1) * columnGap;
	for (const { index } of over) {
		used += narrowest + columnGap / 2;
		if (used > width) break;
		chosen.add(index);
	}
	return chosen;
}

/** Les colonnes fixes de la vue d'ensemble, de gauche à droite. */
export const ROLES = ['origines', 'reseau', 'entree', 'machines', 'stockage'];
const MACHINES = 3;
/** @type {Record<string, number>} */
const ROLE_OF = {
	internet: 0,
	clients: 0,
	device: 0,
	router: 1,
	tunnel: 2,
	proxy: 2,
	vpn: 2,
	nas: 4
};

/**
 * @typedef {{ from: string, to: string, kind: string, rate?: number | null, text?: string, down?: boolean, forward?: number | null, back?: number | null }} OverviewLink
 * @typedef {OverviewLink & { count?: number, twigs?: OverviewLink[] }} PlacedLink
 */

/**
 * La vue d'ensemble en colonnes fixes, titrées par rôle : une machine y garde sa place quoi qu'il arrive
 * aux liens. Un hôte est un cadre qui contient ses invités ; entre deux blocs d'un même cadre, pas de
 * trait. Plusieurs liens d'une source et d'une nature vers un même cadre font un seul tronc (« ×N »),
 * qui se ramifie à l'entrée du cadre. Chaque trait va de gauche à droite : un lien qui revient est
 * retourné, avec ses deux débits.
 * @param {LayoutNode[]} nodes
 * @param {OverviewLink[]} links Liens de la vue d'ensemble, opposés déjà réunis.
 * @returns {{ columns: string[][], roles: string[], frames: Map<string, string[]>, links: PlacedLink[] }}
 */
export function overviewLayout(nodes, links) {
	const byId = new Map(nodes.map((node) => [node.id, node]));
	/** @param {string} id */
	const role = (id) => ROLE_OF[byId.get(id)?.kind ?? ''] ?? MACHINES;
	const hosts = nodes.filter((node) => node.kind === 'host');
	const first = hosts.find((host) => !host.id.includes('/')) ?? hosts[0];
	/** Le cadre d'un bloc : l'hôte lui-même, ou celui d'un invité de la colonne des machines. @param {string} id */
	const frameOf = (id) => {
		const node = byId.get(id);
		if (node?.kind === 'host') return id;
		if (!first || !node?.guest || role(id) !== MACHINES) return null;
		const own = hostOfGuest(node.guest);
		return (hosts.find((host) => host.id === own) ?? first).id;
	};
	/** @param {string} id */
	const outer = (id) => frameOf(id) ?? id;

	const oriented = links
		.filter((link) => byId.has(link.from) && byId.has(link.to))
		.map((link) =>
			role(link.from) <= role(link.to)
				? link
				: {
						...link,
						from: link.to,
						to: link.from,
						...(link.forward === undefined ? {} : { forward: link.back, back: link.forward })
					}
		);
	const shown = new Set(oriented.flatMap((link) => [link.from, link.to]));
	/** @type {Map<string, string[]>} */
	const frames = new Map();
	for (const id of shown) {
		const frame = frameOf(id);
		if (!frame) continue;
		const guests = frames.get(frame) ?? [];
		frames.set(frame, frame === id ? guests : [...guests, id]);
	}

	// Le montage, les messages entre voisins : ils se lisent dans leurs vues, pas dans le cadre.
	const between = oriented.filter(
		(link) => !frameOf(link.from) || outer(link.from) !== outer(link.to)
	);
	/** @type {Map<string, OverviewLink[]>} */
	const groups = new Map();
	for (const link of between) {
		if (!frameOf(link.to)) continue;
		const key = `${link.from}|${link.kind}|${outer(link.to)}`;
		groups.set(key, [...(groups.get(key) ?? []), link]);
	}
	const bundles = [...groups.values()].filter((group) => group.length > 1);
	const bundled = new Set(bundles.flat());
	/** @type {PlacedLink[]} */
	const trunks = bundles.map((group) => {
		const rates = /** @type {number[]} */ (
			group.map((link) => link.rate).filter((rate) => rate != null)
		);
		const rate = rates.length ? rates.reduce((sum, value) => sum + value, 0) : null;
		const to = outer(group[0].to);
		return {
			from: group[0].from,
			to,
			kind: group[0].kind,
			rate,
			text: rate ? formatRate(rate) : '',
			down: group.every((link) => link.down),
			count: group.length,
			// Un trait mesuré à zéro : fin, sans paquets ni infobulle, le tronc porte le débit.
			twigs: group
				.filter((link) => link.to !== to)
				.map((link) => ({
					from: link.from,
					to: link.to,
					kind: link.kind,
					rate: 0,
					down: link.down
				}))
		};
	});

	/** @type {string[][]} */
	const all = ROLES.map(() => []);
	const items = [...new Set([...shown].map(outer))];
	for (const id of items) all[role(id)].push(id);
	const columns = untangle(
		all,
		between.map((link) => ({ from: outer(link.from), to: outer(link.to) })),
		new Map(items.map((id) => [id, byId.get(id)?.kind ?? '']))
	);
	const kept = columns.flatMap((column, i) => (column.length ? [{ column, role: ROLES[i] }] : []));

	// Dans un cadre, un invité se place du côté de ce qu'il touche.
	const at = new Map(
		kept.flatMap(({ column }) => column.map((id, i) => [id, (i + 0.5) / column.length]))
	);
	/** @param {string} id */
	const pull = (id) => {
		const near = between.flatMap((link) =>
			link.from === id ? [outer(link.to)] : link.to === id ? [outer(link.from)] : []
		);
		if (!near.length) return 0.5;
		return near.reduce((sum, other) => sum + (at.get(other) ?? 0.5), 0) / near.length;
	};
	for (const guests of frames.values()) {
		guests.sort(
			(a, b) =>
				pull(a) - pull(b) ||
				String(byId.get(a)?.guest).localeCompare(String(byId.get(b)?.guest), undefined, {
					numeric: true
				})
		);
	}
	return {
		columns: kept.map(({ column }) => column),
		roles: kept.map(({ role }) => role),
		frames,
		links: [...between.filter((link) => !bundled.has(link)), ...trunks]
	};
}

/**
 * Regroupe les invités sous leur hôte dans n'importe quelle vue (hors zoom), puis replie les hôtes
 * non dépliés en cartes macro : leurs liens externes arrivent proprement sur le bord de l'hôte,
 * agrégés par `(from, to, kind)` avec le compteur `×N` et la liste des invités desservis (`guests`).
 * @param {{ nodes: LayoutNode[], links: PlacedLink[], columns: string[][], roles?: string[], frames?: Map<string, string[]> }} base
 * @param {Set<string>} expanded Hôtes explicitement dépliés par l'utilisateur.
 * @returns {{ columns: string[][], roles?: string[], frames: Map<string, string[]>, collapsed: Set<string>, links: (PlacedLink & { guests?: string[] })[] }}
 */
export function foldHostFrames(base, expanded) {
	const byId = new Map(base.nodes.map((node) => [node.id, node]));
	/** @type {Map<string, string[]>} */
	const frames = new Map();
	if (base.frames?.size) {
		for (const [host, guests] of base.frames) frames.set(host, [...guests]);
	} else {
		// Dans les vues spécialisées (ACCÈS, ENTRANT, MAISON…), on ne regroupe un hôte que si au moins
		// 3 de ses invités se trouvent dans la même colonne SANS liens internes entre eux : ainsi une vue
		// comme MAISON (Caméras -> Frigate -> Mosquitto -> HAOS) garde toute sa chaîne étalée en colonnes.
		const hosts = base.nodes.filter((node) => node.kind === 'host');
		const first = hosts.find((host) => !host.id.includes('/')) ?? hosts[0];
		if (first) {
			/** @type {Map<string, number>} */
			const colOf = new Map();
			base.columns.forEach((column, c) => {
				for (const id of column) colOf.set(id, c);
			});
			/** @type {Map<string, string[]>} */
			const buckets = new Map();
			for (const id of colOf.keys()) {
				const node = byId.get(id);
				if (!node?.guest || node.kind === 'host') continue;
				const own = hostOfGuest(node.guest);
				const host = (hosts.find((item) => item.id === own) ?? first).id;
				buckets.set(host, [...(buckets.get(host) ?? []), id]);
			}
			for (const [host, guests] of buckets) {
				if (guests.length < 3) continue;
				const guestSet = new Set(guests);
				const cols = new Set(guests.map((g) => colOf.get(g)));
				const hasInternal = base.links.some(
					(link) => guestSet.has(link.from) && guestSet.has(link.to)
				);
				if (cols.size === 1 && !hasInternal) frames.set(host, guests);
			}
		}
	}

	/** Hôtes avec au moins 2 invités et non dépliés -> mode macro (puces compactes + liens sur le cadre). */
	const collapsed = new Set(
		[...frames.entries()]
			.filter(([host, guests]) => guests.length >= 2 && !expanded.has(host))
			.map(([host]) => host)
	);

	/** @type {Map<string, string>} */
	const collapsedOwner = new Map();
	for (const host of collapsed) {
		for (const guest of frames.get(host) ?? []) collapsedOwner.set(guest, host);
	}

	// Pour les vues non-overview où on vient de former des cadres d'hôtes, on remplace les invités dans
	// leurs colonnes par leur hôte (placé dans la colonne de son premier invité).
	let columns = base.columns;
	if (!base.frames?.size && frames.size) {
		/** @type {Map<string, string>} */
		const owner = new Map();
		for (const [host, guests] of frames) {
			for (const guest of guests) owner.set(guest, host);
		}
		const placedHost = new Set();
		columns = base.columns
			.map((column) => {
				/** @type {string[]} */
				const next = [];
				for (const id of column) {
					const host = owner.get(id);
					if (host) {
						if (!placedHost.has(host)) {
							placedHost.add(host);
							next.push(host);
						}
					} else if (!frames.has(id) || !placedHost.has(id)) {
						if (frames.has(id)) placedHost.add(id);
						next.push(id);
					}
				}
				return next;
			})
			.filter((column) => column.length > 0);
	}

	// Déplie les twigs d'un tronc existant avant de ré-agréger proprement selon `collapsed`.
	/** @type {(PlacedLink & { guests?: string[] })[]} */
	const flat = [];
	for (const link of base.links) {
		if (collapsed.has(link.to) && link.twigs?.length) {
			flat.push({
				...link,
				twigs: undefined,
				guests: link.twigs.map((twig) => twig.to)
			});
			continue;
		}
		const fromHost = collapsedOwner.get(link.from);
		const toHost = collapsedOwner.get(link.to);
		if (!fromHost && !toHost) {
			flat.push(link);
			continue;
		}
		const from = fromHost ?? link.from;
		const to = toHost ?? link.to;
		if (from === to) continue;
		const guests = [];
		if (fromHost) guests.push(link.from);
		if (toHost) guests.push(link.to);
		flat.push({ ...link, from, to, twigs: undefined, guests });
	}

	// Agrège les liens qui tombent désormais sur la même paire `(from, to, kind)` après repli.
	/** @type {Map<string, PlacedLink & { guests?: string[] }>} */
	const merged = new Map();
	for (const link of flat) {
		const isFolded = collapsed.has(link.from) || collapsed.has(link.to);
		if (!isFolded) {
			merged.set(`raw:${merged.size}`, link);
			continue;
		}
		const key = `${link.from}|${link.to}|${link.kind}`;
		const prev = merged.get(key);
		if (!prev) {
			merged.set(key, {
				...link,
				count: link.count ?? 1,
				guests: link.guests ? [...new Set(link.guests)] : []
			});
			continue;
		}
		const rates = [prev.rate, link.rate].filter((r) => typeof r === 'number');
		const rate = rates.length ? rates.reduce((a, b) => a + b, 0) : null;
		const guests = [...new Set([...(prev.guests ?? []), ...(link.guests ?? [])])];
		const count = (prev.count ?? 1) + (link.count ?? 1);
		merged.set(key, {
			...prev,
			rate,
			text: rate ? formatRate(rate) : prev.text || link.text || '',
			down: Boolean(prev.down && link.down),
			count,
			guests
		});
	}

	const links = [...merged.values()].map((link) => ({
		...link,
		count: link.count && link.count > 1 ? link.count : undefined
	}));

	return { columns, roles: base.roles, frames, collapsed, links };
}
