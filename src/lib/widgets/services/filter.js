/**
 * Les groupes connus gardent leur ordre. Les autres suivent dans l'ordre de leur
 * première tuile, avec le nom exact qu'utilise le filtre.
 * @param {{ group?: string }[]} services
 * @param {Iterable<string>} preferred
 */
export function serviceGroupIds(services, preferred) {
	/** @type {Set<string>} */
	const used = new Set();
	for (const { group } of services) {
		if (group?.trim()) used.add(group);
	}
	const ids = [];
	for (const id of preferred) {
		if (used.delete(id)) ids.push(id);
	}
	return [...ids, ...used];
}

/**
 * @param {any[]} services
 * @param {{ group?: string | null, query?: string }} filter
 * @returns {any[]}
 */
export function filterServices(services, { group = null, query = '' }) {
	const needle = query.trim().toLocaleLowerCase('fr');
	return services.filter(
		(service) =>
			(!group || service.group === group) &&
			(!needle ||
				service.name.toLocaleLowerCase('fr').includes(needle) ||
				service.meta.toLocaleLowerCase('fr').includes(needle))
	);
}

/**
 * Range les services selon une liste de noms. Ceux qu'elle ne cite pas, ajoutés depuis au fichier,
 * viennent après dans l'ordre du fichier ; un nom qui n'existe plus est ignoré.
 * @param {any[]} services
 * @param {string[]} order
 * @returns {any[]}
 */
export function orderServices(services, order) {
	const rank = new Map(order.map((name, i) => [name, i]));
	/** @param {any} service */
	const rankOf = (service) => rank.get(service.name) ?? order.length;
	return [...services].sort((a, b) => rankOf(a) - rankOf(b));
}

/**
 * Déplace un nom à un rang donné, les autres se décalent. Un rang hors de la liste est ramené au bord.
 * @param {string[]} names
 * @param {string} name
 * @param {number} index
 * @returns {string[]}
 */
export function moveName(names, name, index) {
	if (!names.includes(name)) return names;
	const rest = names.filter((other) => other !== name);
	const to = Math.max(0, Math.min(index, rest.length));
	return [...rest.slice(0, to), name, ...rest.slice(to)];
}

/**
 * Déplace un nom à l'intérieur de son groupe, et rend l'ordre complet : un service ne change pas de
 * gestionnaire, et l'ordre des autres ne bouge pas.
 * @param {string[][]} groups
 * @param {string} name
 * @param {number} index Rang visé dans son groupe.
 * @returns {string[]}
 */
export function moveWithin(groups, name, index) {
	return groups.flatMap((group) => (group.includes(name) ? moveName(group, name, index) : group));
}

/**
 * Rangées de la carte : les gestionnaires sont côte à côte et se lisent de haut en bas. Le moins de
 * rangées possible, donc la carte la moins haute, tant que les cellules gardent leur largeur.
 * @param {number[]} counts Nombre d'objets de chaque gestionnaire.
 * @param {number} width Largeur disponible.
 * @param {number} cell Largeur minimale d'une cellule, écart compris.
 * @param {number} [spacing] Écart entre deux gestionnaires.
 * @returns {number}
 */
export function boardRows(counts, width, cell, spacing = 0) {
	const shown = counts.filter((count) => count > 0);
	const most = Math.max(1, ...shown);
	const room = width - spacing * Math.max(0, shown.length - 1);
	for (let rows = 1; rows < most; rows += 1) {
		const columns = shown.reduce((sum, count) => sum + Math.ceil(count / rows), 0);
		if (columns * cell <= room) return rows;
	}
	return most;
}

/**
 * Lignes que prennent des puces posées l'une après l'autre.
 * @param {number[]} widths Largeur de chaque puce, écart compris.
 * @param {number} room Largeur disponible, écart compris.
 */
export function pillLines(widths, room) {
	let lines = widths.length ? 1 : 0;
	let used = 0;
	for (const width of widths) {
		if (used && used + width > room) {
			lines += 1;
			used = 0;
		}
		used += width;
	}
	return lines;
}

/**
 * Grille `(cols, rows)` du mode agrandi : choisit le découpage qui remplit au mieux le rectangle
 * disponible autour du ratio cible `largeur / hauteur`, en limitant les cases vides.
 * @param {number} count Nombre de tuiles.
 * @param {number} width Largeur disponible, en px.
 * @param {number} height Hauteur disponible, en px.
 * @param {number} [targetRatio]
 * @param {number} [minTileWidth]
 * @returns {{ cols: number, rows: number }}
 */
export function xlGrid(count, width, height, targetRatio = 2.45, minTileWidth = 140) {
	if (!count || !width || !height) return { cols: 1, rows: Math.max(1, count) };
	let best = { cols: 1, rows: count, score: Infinity };
	const maxCols = Math.min(count, Math.max(1, Math.floor(width / minTileWidth)));
	for (let cols = 1; cols <= maxCols; cols += 1) {
		const rows = Math.ceil(count / cols);
		const ratio = width / cols / (height / rows);
		const emptyPenalty = ((cols * rows - count) / count) * 0.45;
		const score = Math.abs(Math.log(ratio / targetRatio)) + emptyPenalty;
		if (score < best.score) best = { cols, rows, score };
	}
	return { cols: best.cols, rows: best.rows };
}

/**
 * Taille M : autant de colonnes que la largeur en porte, à la hauteur normale d'une tuile. Si les rangées
 * débordent, le découpage de L, qui remplit la hauteur donnée (`fill`) : M ne défile pas là où L tient.
 * @param {number} count
 * @param {number} width
 * @param {number} height 0 tant que la carte n'est pas mesurée.
 * @param {{ width: number, height: number, gap: number, minWidth: number }} tile
 * @returns {{ cols: number, rows: number, fill: boolean }}
 */
export function mdGrid(count, width, height, tile) {
	const cols = Math.max(1, Math.floor((width + tile.gap) / (tile.width + tile.gap)));
	const rows = Math.max(1, Math.ceil(count / cols));
	if (!height || rows * (tile.height + tile.gap) - tile.gap <= height) {
		return { cols, rows, fill: false };
	}
	return { ...xlGrid(count, width, Math.max(90, height), undefined, tile.minWidth), fill: true };
}

/** Part de sa hauteur qu'une tuile de L garde au moins : une ligne de S (1,75 rem sur 4,1), comme dans le style. */
const MIN_SHARE = 1.75 / 4.1;

/**
 * Taille L (tuiles) : répartit un nombre entier de colonnes par socle pour que toutes les tuiles
 * gardent la même largeur visuelle d'un socle à l'autre, sans élargir inutilement un socle à 1 colonne.
 * Phase 1 : la répartition où la tuile la plus serrée garde le plus de sa hauteur.
 * Phase 2 : évite des colonnes trop étirées (ex. vue à plat ou écran très large).
 * @param {{ items: number, pods: number, hasHeader: boolean }[]} sections
 * @param {number} width Largeur disponible du plateau, en px.
 * @param {number} height Hauteur disponible, en px (0 tant que non mesurée).
 * @param {{
 *   tileWidth: number,
 *   tileHeight: number,
 *   tileGap: number,
 *   minTileWidth: number,
 *   maxTileWidth: number,
 *   sectionGap: number,
 *   sectionPad: number,
 *   headerHeight: number,
 *   podColWidth: number,
 *   podRowHeight: number,
 *   podChrome: number
 * }} opts
 * @returns {{ cols: number, rows: number, fill: boolean }[]}
 */
export function planTileSections(sections, width, height, opts) {
	if (!sections.length) return [];
	const {
		tileWidth,
		tileHeight,
		tileGap,
		minTileWidth,
		maxTileWidth,
		sectionGap,
		sectionPad,
		headerHeight,
		podColWidth,
		podRowHeight,
		podChrome
	} = opts;
	const n = sections.length;
	const overhead =
		Math.max(0, n - 1) * sectionGap +
		sections.reduce((sum, section) => sum + (section.hasHeader ? sectionPad : 0), 0);
	const usableW = Math.max(minTileWidth, width - overhead);
	const cols = sections.map(() => 1);
	let totalCols = n;

	const maxColsComfortable = Math.max(n, Math.floor(usableW / tileWidth));
	const maxColsMin = Math.max(n, Math.floor(usableW / minTileWidth));

	/** @param {number} c @param {number} tot */
	const innerW = (c, tot) => Math.max(minTileWidth, (usableW * c) / tot);
	/** @param {{ pods: number }} section @param {number} w */
	const podsH = (section, w) => {
		if (!section.pods) return 0;
		const podCols = Math.max(1, Math.floor((w + tileGap) / podColWidth));
		return Math.ceil(section.pods / podCols) * podRowHeight + podChrome;
	};
	/** @param {number} i @param {number} [c] @param {number} [tot] */
	const needH = (i, c = cols[i], tot = totalCols) => {
		const section = sections[i];
		const head = section.hasHeader ? headerHeight : 0;
		const rows = section.items ? Math.ceil(section.items / c) : 0;
		const tilesH = rows ? rows * tileHeight + (rows - 1) * tileGap : 0;
		return head + tilesH + podsH(section, innerW(c, tot));
	};
	/** @param {number} i */
	const canSplit = (i) => {
		const section = sections[i];
		return section.items > cols[i] || (section.items === 0 && section.pods > cols[i]);
	};

	const sum = (/** @type {number[]} */ list) => list.reduce((total, value) => total + value, 0);
	/**
	 * Ce que vaut une répartition : la part de sa taille normale que garde la tuile la plus serrée, puis celle
	 * de toutes, au huitième près, puis le moins de colonnes. Négatif : ce qui déborde.
	 * @param {number[]} plan
	 */
	const score = (plan) => {
		const tot = sum(plan);
		const kept = sections.map((section, i) => {
			const over = needH(i, plan[i], tot) - height;
			if (over <= 0) return 8;
			const rows = section.items ? Math.ceil(section.items / plan[i]) : 1;
			const share = 1 - over / rows / tileHeight;
			// Sous la hauteur d'une ligne de S, la carte défile : le moins possible.
			return Math.round((share >= MIN_SHARE ? share : (share - MIN_SHARE) * rows) * 8);
		});
		return [Math.min(...kept), sum(kept), -tot];
	};
	/** @param {number[]} a @param {number[]} b */
	const better = (a, b) => {
		const i = a.findIndex((value, at) => value !== b[at]);
		return i !== -1 && a[i] > b[i];
	};

	if (height > 0) {
		// Toutes les répartitions possibles, pas colonne par colonne : élargir un socle rétrécit les autres, dont
		// les conteneurs peuvent alors perdre une colonne et écraser les tuiles.
		let best = score(cols);
		/** @param {number[]} plan @param {number} left */
		const explore = (plan, left) => {
			const i = plan.length;
			if (i === n) {
				const next = score(plan);
				if (better(next, best)) {
					best = next;
					cols.splice(0, n, ...plan);
				}
				return;
			}
			const most = Math.min(left - (n - i - 1), Math.max(1, sections[i].items || sections[i].pods));
			for (let c = 1; c <= most; c += 1) explore([...plan, c], left - c);
		};
		explore([], maxColsMin);
		totalCols = sum(cols);
		while (totalCols < maxColsComfortable && usableW / totalCols > maxTileWidth) {
			let best = -1;
			let bestH = 0;
			for (let i = 0; i < n; i += 1) {
				if (!canSplit(i)) continue;
				const h = needH(i);
				if (h > bestH) {
					bestH = h;
					best = i;
				}
			}
			if (best === -1) break;
			const wider = cols.map((c, i) => (i === best ? c + 1 : c));
			if (score(wider)[0] < score(cols)[0]) break;
			cols[best] += 1;
			totalCols += 1;
		}
	} else {
		while (totalCols < maxColsComfortable) {
			let best = -1;
			let bestScore = 0;
			for (let i = 0; i < n; i += 1) {
				if (!canSplit(i)) continue;
				const score = Math.ceil(sections[i].items / cols[i]) + sections[i].pods / (4 * cols[i]);
				if (score > bestScore) {
					bestScore = score;
					best = i;
				}
			}
			if (best === -1) break;
			cols[best] += 1;
			totalCols += 1;
		}
	}

	return sections.map((section, i) => {
		const c = cols[i];
		const rows = Math.max(1, Math.ceil(section.items / c));
		const w = innerW(c, totalCols);
		const availTileH =
			height > 0 ? height - (section.hasHeader ? headerHeight : 0) - podsH(section, w) : 0;
		const tilesH = section.items ? rows * tileHeight + (rows - 1) * tileGap : 0;
		const fill = height > 0 && section.items > 0 && tilesH > availTileH;
		return { cols: c, rows, fill };
	});
}

const STATE_RANK = { off: 0, warn: 1 };

/**
 * `status` : hors ligne, puis en alerte, puis le reste ; `name` : alphabétique ;
 * `config` : l'ordre du fichier ; `custom` : l'ordre choisi à la main. À rang égal, l'ordre du
 * fichier est conservé.
 * @param {any[]} services
 * @param {string} [mode]
 * @param {string[]} [order] L'ordre `custom`.
 * @returns {any[]}
 */
export function sortServices(services, mode = 'status', order = []) {
	if (mode === 'custom') return orderServices(services, order);
	if (mode === 'name') {
		return [...services].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
	}
	if (mode !== 'status') return services;
	/** @param {any} service */
	const rank = (service) => STATE_RANK[/** @type {'off' | 'warn'} */ (service.state)] ?? 2;
	return [...services].sort((a, b) => rank(a) - rank(b));
}
