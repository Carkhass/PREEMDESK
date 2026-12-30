import { MIN_HEIGHTS } from './types.js';

/**
 * Le plateau : la surface de l'écran utilisable par les cartes, découpée en cases de taille fixe.
 * Un écran plus grand (ou une interface plus petite) compte plus de cases ; aucune taille n'est
 * imposée. Chaque carte occupe un rectangle de cases (x, y, w, h) ; aucune ne sort du plateau, aucune
 * n'en chevauche une autre, aucune ne passe sous son minimum, sauf si le plateau lui-même est plus petit.
 *
 * Agrandir une carte prend d'abord les cases libres, puis pousse ses voisines vers la place libre,
 * puis les rétrécit jusqu'à leur minimum, en cascade. Réduire une carte peut rendre sa place à la
 * voisine qui la touche.
 *
 * @typedef {{ cols: number, rows: number }} Size
 * @typedef {{ x: number, y: number, w: number, h: number, minW: number, minH: number, locked?: boolean, [key: string]: any }} Card
 * @typedef {'left' | 'right' | 'top' | 'bottom'} Edge
 */

/** Côté d'une case, écart compris, en rem. */
export const PLATEAU_CELL_REM = 1.5;

/**
 * Taille minimale et taille d'ajout de chaque carte, en cases (largeur, hauteur). Les hauteurs
 * minimales reprennent celles des colonnes ; les largeurs gardent la carte lisible.
 * @type {Record<string, { min: [number, number], def: [number, number] }>}
 */
export const CARD_SIZES = {
	node: { min: [12, MIN_HEIGHTS.node], def: [16, 16] },
	guests: { min: [10, MIN_HEIGHTS.guests], def: [16, 11] },
	storage: { min: [10, MIN_HEIGHTS.storage], def: [16, 11] },
	counters: { min: [14, MIN_HEIGHTS.counters], def: [36, 4] },
	services: { min: [14, MIN_HEIGHTS.services], def: [36, 16] },
	traffic: { min: [14, MIN_HEIGHTS.traffic], def: [36, 9] },
	flow: { min: [16, MIN_HEIGHTS.flow], def: [36, 14] },
	topology: { min: [18, MIN_HEIGHTS.topology], def: [36, 18] },
	tabs: { min: [14, MIN_HEIGHTS.tabs], def: [36, 9] },
	'plex-now': { min: [10, MIN_HEIGHTS['plex-now']], def: [18, 9] },
	cameras: { min: [10, MIN_HEIGHTS.cameras], def: [18, 9] },
	terminal: { min: [10, MIN_HEIGHTS.terminal], def: [18, 12] },
	alerts: { min: [10, MIN_HEIGHTS.alerts], def: [18, 8] },
	network: { min: [12, MIN_HEIGHTS.network], def: [18, 13] },
	calendar: { min: [12, MIN_HEIGHTS.calendar], def: [18, 9] },
	releases: { min: [12, MIN_HEIGHTS.releases], def: [18, 10] },
	downloads: { min: [14, MIN_HEIGHTS.downloads], def: [18, 16] },
	requests: { min: [12, MIN_HEIGHTS.requests], def: [18, 12] },
	updates: { min: [12, MIN_HEIGHTS.updates], def: [18, 10] },
	containers: { min: [14, MIN_HEIGHTS.containers], def: [18, 14] },
	backups: { min: [14, MIN_HEIGHTS.backups], def: [18, 12] },
	indexers: { min: [14, MIN_HEIGHTS.indexers], def: [18, 10] },
	certificates: { min: [14, MIN_HEIGHTS.certificates], def: [20, 10] },
	uptime: { min: [14, MIN_HEIGHTS.uptime], def: [18, 10] },
	remote: { min: [16, MIN_HEIGHTS.remote], def: [22, 10] },
	security: { min: [14, MIN_HEIGHTS.security], def: [20, 10] },
	ai: { min: [10, MIN_HEIGHTS.ai], def: [14, 8] },
	api: { min: [10, MIN_HEIGHTS.api], def: [18, 8] },
	frame: { min: [10, MIN_HEIGHTS.frame], def: [24, 14] },
	notes: { min: [10, MIN_HEIGHTS.notes], def: [18, 10] },
	ups: { min: [12, MIN_HEIGHTS.ups], def: [18, 15] },
	energy: { min: [12, MIN_HEIGHTS.energy], def: [18, 12] },
	ticker: { min: [16, 2], def: [40, 2] },
	// Une température et une icône tiennent dans 8 × 6 cases ; plus grandes, elles montrent les heures, puis les jours.
	weather: { min: [8, MIN_HEIGHTS.weather], def: [16, 10] },
	// Une rangée d'initiales tient dans 8 × 5 ; plus grande, chaque lien a son nom.
	links: { min: [8, MIN_HEIGHTS.links], def: [16, 7] },
	speed: { min: [12, MIN_HEIGHTS.speed], def: [18, 14] },
	home: { min: [12, MIN_HEIGHTS.home], def: [18, 10] },
	router: { min: [12, MIN_HEIGHTS.router], def: [18, 11] },
	switch: { min: [12, MIN_HEIGHTS.switch], def: [24, 13] },
	// La scène du réseau : le câble et les constellations côte à côte, la fiche à droite.
	lan: { min: [20, MIN_HEIGHTS.lan], def: [40, 20] },
	facts: { min: [14, MIN_HEIGHTS.facts], def: [22, 12] },
	gallery: { min: [8, MIN_HEIGHTS.gallery], def: [24, 14] },
	git: { min: [12, MIN_HEIGHTS.git], def: [20, 14] }
};

/**
 * Les cartes au contenu fixe, qui ne devraient jamais défiler : en édition, leur minimum est la hauteur
 * où leur contenu tient (sauf `smallCards`). Les cartes faites d'une liste qui peut s'allonger (services,
 * alertes, invités, journal…) défilent, elles, par nature.
 */
export const FIT_CONTENT = new Set([
	'node',
	'router',
	'counters',
	'ups',
	'network',
	'storage',
	'weather',
	'plex-now',
	'speed',
	'cameras',
	'ai',
	'switch'
]);

/** @param {string} type */
export const sizeOf = (type) => CARD_SIZES[type] ?? { min: [10, 4], def: [16, 8] };

/**
 * Le nombre de cases que compte une surface : une case et son écart font `PLATEAU_CELL_REM`.
 * @param {number} width En pixels.
 * @param {number} height
 * @param {number} rem Taille racine, en pixels.
 * @param {number} gap Écart entre deux cases, en pixels.
 * @returns {Size}
 */
export function plateauSize(width, height, rem, gap) {
	const pitch = PLATEAU_CELL_REM * rem;
	return {
		cols: Math.max(1, Math.floor((width + gap) / pitch)),
		rows: Math.max(1, Math.floor((height + gap) / pitch))
	};
}

/** @param {Card} a @param {{ x: number, y: number, w: number, h: number }} b */
export const overlaps = (a, b) =>
	a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * Sur un plateau plus petit que le minimum d'une carte, ce minimum tombe à la taille du plateau.
 * @param {Card[]} cards @param {Size} size
 */
const fitMins = (cards, size) =>
	cards.map((card) => ({
		...card,
		minW: Math.min(card.minW, size.cols),
		minH: Math.min(card.minH, size.rows)
	}));

/** @param {Card[]} next @param {Card[]} original */
const restoreMins = (next, original) =>
	next.map((card, i) => ({ ...card, minW: original[i].minW, minH: original[i].minH }));

/**
 * Tout tient : dans le plateau, sans chevauchement, chaque carte à son minimum au moins.
 * @param {Card[]} cards @param {Size} size
 */
export function fits(cards, size) {
	const fitted = fitMins(cards, size);
	for (const c of fitted) {
		if (c.x < 0 || c.y < 0 || c.x + c.w > size.cols || c.y + c.h > size.rows) return false;
		if (c.w < c.minW || c.h < c.minH) return false;
	}
	for (let i = 0; i < fitted.length; i += 1) {
		for (let j = i + 1; j < fitted.length; j += 1) if (overlaps(fitted[i], fitted[j])) return false;
	}
	return true;
}

/**
 * Le plateau vu dans un repère où le bord travaillé est toujours le bord droit d'une carte : `left`
 * retourne l'axe x ; `bottom` échange x et y ; `top` échange puis retourne.
 * @param {Card[]} cards @param {Edge} edge @param {Size} size
 */
function toFrame(cards, edge, size) {
	const swap = edge === 'top' || edge === 'bottom';
	const flip = edge === 'left' || edge === 'top';
	const span = swap ? size.rows : size.cols;
	return {
		span,
		swap,
		flip,
		cards: cards.map((card) => {
			const c = swap
				? { ...card, x: card.y, y: card.x, w: card.h, h: card.w, minW: card.minH, minH: card.minW }
				: { ...card };
			if (flip) c.x = span - (c.x + c.w);
			return c;
		})
	};
}

/** @param {ReturnType<typeof toFrame>} frame */
function fromFrame(frame) {
	return frame.cards.map((c) => {
		const card = { ...c };
		if (frame.flip) card.x = frame.span - (card.x + card.w);
		if (!frame.swap) return card;
		return {
			...card,
			x: card.y,
			y: card.x,
			w: card.h,
			h: card.w,
			minW: card.minH,
			minH: card.minW
		};
	});
}

/** @param {Card[]} cards @param {Card} self @param {number} from @param {number} to @param {number} y0 @param {number} y1 */
const blockersOf = (cards, self, from, to, y0, y1) =>
	cards.filter((c) => c !== self && c.x < to && c.x + c.w > from && c.y < y1 && c.y + c.h > y0);

/**
 * Décale une carte vers la droite sans la rétrécir, en poussant ce qui la gêne : ne réussit que si
 * toute la chaîne trouve de la place libre avant le bord du plateau.
 * @param {ReturnType<typeof toFrame>} frame @param {Card} card @param {number} amount
 */
function pushOnly(frame, card, amount) {
	if (amount <= 0) return true;
	if (card.locked) return false;
	if (card.x + card.w + amount > frame.span) return false;
	const right = card.x + card.w;
	for (const other of blockersOf(
		frame.cards,
		card,
		right,
		right + amount,
		card.y,
		card.y + card.h
	)) {
		if (!pushOnly(frame, other, right + amount - other.x)) return false;
	}
	card.x += amount;
	return true;
}

/**
 * Libère `amount` cases à gauche d'une carte : en la poussant vers de la place libre, sinon en la
 * rétrécissant jusqu'à son minimum, puis en poussant ou rétrécissant ses propres voisines.
 * @param {ReturnType<typeof toFrame>} frame @param {Card} card @param {number} amount
 */
function makeRoom(frame, card, amount) {
	if (amount <= 0) return true;
	if (card.locked) return false;
	const trial = frame.cards.map((c) => ({ ...c }));
	if (pushOnly({ ...frame, cards: trial }, trial[frame.cards.indexOf(card)], amount)) {
		frame.cards.forEach((c, i) => Object.assign(c, trial[i]));
		return true;
	}
	const give = Math.min(amount, card.w - card.minW);
	card.x += give;
	card.w -= give;
	const rest = amount - give;
	if (!rest) return true;
	if (card.x + card.w + rest > frame.span) return false;
	const right = card.x + card.w;
	for (const other of blockersOf(frame.cards, card, right, right + rest, card.y, card.y + card.h)) {
		if (!makeRoom(frame, other, right + rest - other.x)) return false;
	}
	card.x += rest;
	return true;
}

/** @param {ReturnType<typeof toFrame>} frame @param {Card} card @param {number} amount */
function grow(frame, card, amount) {
	const right = card.x + card.w;
	if (right + amount > frame.span) return false;
	const blockers = blockersOf(
		frame.cards,
		card,
		right,
		right + amount,
		card.y,
		card.y + card.h
	).sort((a, b) => a.x - b.x);
	for (const other of blockers) {
		if (!makeRoom(frame, other, right + amount - other.x)) return false;
	}
	card.w += amount;
	return true;
}

/**
 * Avec `follow`, chaque voisine collée au bord réduit, et qui peut s'étendre sans rien chevaucher,
 * reprend la place libérée.
 * @param {ReturnType<typeof toFrame>} frame @param {Card} card @param {number} amount @param {boolean} follow
 */
function shrink(frame, card, amount, follow) {
	if (card.w - amount < card.minW) return false;
	const right = card.x + card.w;
	card.w -= amount;
	if (!follow) return true;
	const neighbours = frame.cards.filter(
		(c) => c !== card && !c.locked && c.x === right && c.y < card.y + card.h && c.y + c.h > card.y
	);
	for (const other of neighbours) {
		if (!blockersOf(frame.cards, other, right - amount, right, other.y, other.y + other.h).length) {
			other.x -= amount;
			other.w += amount;
		}
	}
	return true;
}

/**
 * Déplace un bord de carte de `delta` cases (positif : la carte grandit). Applique le plus grand
 * déplacement possible jusqu'à `delta`, et dit s'il a été limité.
 * @param {Card[]} cards
 * @param {number} index La carte dont le bord bouge.
 * @param {Edge} edge
 * @param {number} delta
 * @param {Size} size
 * @param {boolean} [follow]
 * @returns {{ cards: Card[], applied: number, limited: boolean }}
 */
export function moveEdge(cards, index, edge, delta, size, follow = true) {
	const attempt = (/** @type {number} */ d) => {
		const frame = toFrame(fitMins(cards, size), edge, size);
		const card = frame.cards[index];
		const ok = d > 0 ? grow(frame, card, d) : shrink(frame, card, -d, follow);
		if (!ok) return null;
		const next = restoreMins(fromFrame(frame), cards);
		return fits(next, size) ? next : null;
	};
	if (!cards[index]) return { cards, applied: 0, limited: false };
	if (cards[index].locked) return { cards, applied: 0, limited: delta !== 0 };
	const step = delta > 0 ? -1 : 1;
	for (let d = delta; d !== 0; d += step) {
		const next = attempt(d);
		if (next) return { cards: next, applied: d, limited: d !== delta };
	}
	return { cards, applied: 0, limited: delta !== 0 };
}

/**
 * Déplace plusieurs bords d'une même carte, par exemple les deux bords d'un coin. L'ordre peut
 * compter (une voisine en diagonale) : si le premier bloque, l'autre ordre a sa chance.
 * @param {Card[]} cards
 * @param {number} index
 * @param {{ edge: Edge, delta: number }[]} moves
 * @param {Size} size
 * @returns {{ cards: Card[], limited: { edge: Edge, delta: number } | null }}
 */
export function moveEdges(cards, index, moves, size) {
	const run = (/** @type {{ edge: Edge, delta: number }[]} */ ordered) =>
		ordered.reduce(
			(state, { edge, delta }) => {
				if (!delta) return state;
				const result = moveEdge(state.cards, index, edge, delta, size);
				return { cards: result.cards, limited: result.limited ? { edge, delta } : state.limited };
			},
			{ cards, limited: /** @type {{ edge: Edge, delta: number } | null} */ (null) }
		);
	const first = run(moves);
	if (!first.limited || moves.length < 2) return first;
	const second = run([...moves].reverse());
	return second.limited ? first : second;
}

/**
 * Où une carte peut se poser sans rien chevaucher, au plus près de (x, y) ; `null` si nulle part.
 * @param {Card[]} cards @param {number} index L'index de la carte, ou -1 pour une nouvelle.
 * @param {{ w: number, h: number }} dims @param {number} x @param {number} y @param {Size} size
 */
export function nearestFree(cards, index, dims, x, y, size) {
	const others = cards.filter((_, i) => i !== index);
	/** @type {{ x: number, y: number, distance: number } | null} */
	let best = null;
	for (let ty = 0; ty + dims.h <= size.rows; ty += 1) {
		for (let tx = 0; tx + dims.w <= size.cols; tx += 1) {
			const rect = { x: tx, y: ty, w: dims.w, h: dims.h };
			if (others.some((o) => overlaps(o, rect))) continue;
			const distance = Math.abs(tx - x) + Math.abs(ty - y);
			if (!best || distance < best.distance) best = { x: tx, y: ty, distance };
		}
	}
	return best;
}

/**
 * Pose une carte en (x, y). Sur de la place libre, elle s'y pose. Sur une seule carte, les deux
 * s'échangent si chacune tient à la place de l'autre. Sinon, elle prend la place libre la plus proche.
 * @param {Card[]} cards @param {number} index @param {number} x @param {number} y @param {Size} size
 * @returns {{ cards: Card[], kind: 'none' | 'move' | 'swap' | 'nearest' | 'blocked', with?: number }}
 */
export function moveCard(cards, index, x, y, size) {
	const card = cards[index];
	if (!card) return { cards, kind: 'none' };
	if (card.locked) return { cards, kind: 'blocked' };
	x = Math.max(0, Math.min(size.cols - card.w, x));
	y = Math.max(0, Math.min(size.rows - card.h, y));
	if (x === card.x && y === card.y) return { cards, kind: 'none' };
	const target = { x, y, w: card.w, h: card.h };
	const hit = cards.flatMap((c, i) => (i !== index && overlaps(c, target) ? [i] : []));
	if (!hit.length) {
		return { cards: cards.map((c, i) => (i === index ? { ...c, x, y } : c)), kind: 'move' };
	}
	if (hit.length === 1 && !cards[hit[0]].locked) {
		const other = cards[hit[0]];
		const swapped = cards.map((c, i) =>
			i === index
				? { ...c, x: other.x, y: other.y }
				: i === hit[0]
					? { ...c, x: card.x, y: card.y }
					: c
		);
		if (fits(swapped, size)) return { cards: swapped, kind: 'swap', with: hit[0] };
	}
	const spot = nearestFree(cards, index, card, x, y, size);
	if (spot && (spot.x !== card.x || spot.y !== card.y)) {
		return {
			cards: cards.map((c, i) => (i === index ? { ...c, x: spot.x, y: spot.y } : c)),
			kind: 'nearest'
		};
	}
	return { cards, kind: 'blocked' };
}

/**
 * Une nouvelle carte, à la place libre la plus haute puis la plus à gauche : en taille d'ajout, sinon
 * à son minimum. `null` s'il n'y a de place nulle part.
 * @param {Card[]} cards @param {Card} card @param {Size} size
 */
export function addCard(cards, card, size) {
	for (const dims of [
		{ w: Math.min(card.w, size.cols), h: Math.min(card.h, size.rows) },
		{ w: Math.min(card.minW, size.cols), h: Math.min(card.minH, size.rows) }
	]) {
		const spot = nearestFree(cards, -1, dims, 0, 0, size);
		if (spot) return [...cards, { ...card, ...dims, x: spot.x, y: spot.y }];
	}
	return null;
}

/**
 * Une disposition portée sur un autre plateau, à l'échelle : positions et tailles proportionnelles,
 * minimums respectés dans la limite du plateau.
 * @template {Card} T
 * @param {T[]} cards @param {Size} from @param {Size} to
 * @returns {T[]}
 */
export function scaleCards(cards, from, to) {
	const sx = to.cols / from.cols;
	const sy = to.rows / from.rows;
	// D'abord les proportions seules : rien ne déborde ni ne se chevauche. Remonter une carte à son minimum
	// sur place la faisait sortir du plateau (celle du bas) ou mordre sur sa voisine.
	let work = cards.map((c) => {
		const x = Math.min(Math.round(c.x * sx), to.cols - 1);
		const y = Math.min(Math.round(c.y * sy), to.rows - 1);
		const w = Math.max(1, Math.min(Math.round((c.x + c.w) * sx), to.cols) - x);
		const h = Math.max(1, Math.min(Math.round((c.y + c.h) * sy), to.rows) - y);
		// Le temps de la remise à niveau, une carte trop petite ne bloque pas les autres.
		return { ...c, x, y, w, h, minW: Math.min(c.minW, w), minH: Math.min(c.minH, h) };
	});
	// Puis chaque carte retrouve son minimum en poussant ou en rétrécissant ses voisines, comme un geste.
	cards.forEach((c, i) => {
		for (const [size, edges] of /** @type {const} */ ([
			['h', ['bottom', 'top']],
			['w', ['right', 'left']]
		])) {
			const wanted = Math.min(size === 'h' ? c.minH : c.minW, size === 'h' ? to.rows : to.cols);
			for (const edge of edges) {
				const missing = wanted - work[i][size];
				if (missing > 0)
					work = /** @type {typeof work} */ (moveEdge(work, i, edge, missing, to).cards);
			}
			const card = work[i];
			work[i] = { ...card, [size === 'h' ? 'minH' : 'minW']: Math.min(wanted, card[size]) };
		}
	});
	return /** @type {T[]} */ (
		work.map((card, i) => ({ ...card, minW: cards[i].minW, minH: cards[i].minH }))
	);
}

/**
 * Répartit `total` entre des poids, en entiers dont la somme fait exactement `total` (plus forts
 * restes). Sans poids positif, tout va au dernier.
 * @param {number} total
 * @param {number[]} weights
 * @returns {number[]}
 */
export function distribute(total, weights) {
	const sum = weights.reduce((a, b) => a + Math.max(0, b), 0);
	if (!weights.length) return [];
	if (sum <= 0) return weights.map((_, i) => (i === weights.length - 1 ? total : 0));
	const raw = weights.map((w) => (Math.max(0, w) / sum) * total);
	const out = raw.map(Math.floor);
	let left = total - out.reduce((a, b) => a + b, 0);
	const order = raw.map((r, i) => [r - Math.floor(r), i]).sort((a, b) => b[0] - a[0]);
	for (let k = 0; left > 0 && order.length; k = (k + 1) % order.length, left -= 1)
		out[order[k][1]] += 1;
	return out;
}

/**
 * Largeurs des colonnes en cases : une colonne en rem garde sa largeur (1,5 rem par case), les
 * colonnes en `1fr` se partagent le reste. Si les colonnes fixes ne tiennent pas, tout se réduit à
 * l'échelle.
 * @param {string[]} widths
 * @param {number} cols
 */
export function columnCells(widths, cols) {
	const fixed = widths.map((w) => (w.endsWith('rem') ? parseFloat(w) / PLATEAU_CELL_REM : 0));
	const flexible = widths.map((w) => (w.endsWith('rem') ? 0 : 1));
	const taken = fixed.reduce((a, b) => a + b, 0);
	const free = cols - taken;
	if (!flexible.some(Boolean) || free < flexible.filter(Boolean).length) {
		return distribute(
			cols,
			widths.map((w, i) => fixed[i] || 1)
		);
	}
	const shares = distribute(Math.round(free), flexible);
	const out = fixed.map((f, i) => (flexible[i] ? shares[i] : Math.round(f)));
	// L'arrondi des colonnes fixes peut laisser une case : elle va à la colonne souple.
	const gap = cols - out.reduce((a, b) => a + b, 0);
	out[flexible.lastIndexOf(1)] += gap;
	return out;
}

/**
 * Hauteurs des rangées d'une colonne : les cartes réglées gardent leur hauteur, les autres partent de
 * leur taille d'ajout ; le reste va aux cartes qui remplissent, sinon aux autres. Trop haut : les
 * cartes sans hauteur réglée cèdent d'abord, jusqu'à leur minimum, puis les autres.
 * @param {{ sized: number | null, def: number, min: number, fill: number }[]} items
 * @param {number} rows
 */
export function columnHeights(items, rows) {
	const heights = items.map((item) => Math.max(item.min, item.sized ?? item.def));
	let extra = rows - heights.reduce((a, b) => a + b, 0);
	if (extra > 0) {
		const filling = items.map((item) => (item.sized === null ? item.fill : 0));
		const natural = items.map((item) => (item.sized === null ? item.def : 0));
		const weights = filling.some((w) => w > 0) ? filling : natural;
		distribute(extra, weights).forEach((add, i) => (heights[i] += add));
		return heights;
	}
	/** @type {((item: (typeof items)[number]) => boolean)[]} */
	const passes = [(item) => item.sized === null, () => true];
	for (const pass of passes) {
		if (extra >= 0) break;
		const room = items.map((item, i) => (pass(item) ? heights[i] - item.min : 0));
		const total = room.reduce((a, b) => a + b, 0);
		if (!total) continue;
		const take = Math.min(-extra, total);
		distribute(take, room).forEach((cut, i) => (heights[i] -= cut));
		extra += take;
	}
	if (extra < 0) {
		// Plus petit que la somme des minimums : tout se réduit à l'échelle, d'au moins une case.
		const scaled = distribute(rows, heights);
		return scaled.map((h) => Math.max(1, h));
	}
	return heights;
}

/**
 * Une disposition en colonnes (l'ancien format) posée sur le plateau : chaque colonne prend sa
 * largeur en cases, ses cartes s'empilent de haut en bas (côte à côte avec `beside`), la rangée du bas
 * se pose en bas, et une carte étalée sur plusieurs colonnes prend le bas de celles-ci.
 * @template {{ type: string, height: number | null, grow: number, span: number }} S
 * @param {{ main: S[], bottom: S[], band: (S & { span: number }) | null, covered: boolean }[]} columns
 * @param {string[]} widths
 * @param {Size} size
 * @param {(type: string) => boolean} isFill Une carte qui remplit sa colonne.
 * @returns {{ cards: (S & Card)[] }}
 */
export function fromColumns(columns, widths, size, isFill) {
	const cellsWide = columnCells(widths, size.cols);
	const starts = cellsWide.map((_, i) => cellsWide.slice(0, i).reduce((a, b) => a + b, 0));
	/** @type {(S & Card)[]} */
	const cards = [];
	/** @param {S} slot @param {number} x @param {number} y @param {number} w @param {number} h */
	const place = (slot, x, y, w, h) => {
		const { min } = sizeOf(slot.type);
		cards.push({ ...slot, x, y, w, h, minW: min[0], minH: min[1] });
	};
	const bandHeights = columns.map(() => 0);
	columns.forEach((column, c) => {
		const band = column.band;
		if (!band) return;
		const { min, def } = sizeOf(band.type);
		const h = Math.min(size.rows - 1, Math.max(min[1], band.height ?? def[1]));
		const x = starts[c];
		const w = cellsWide.slice(c, c + band.span).reduce((a, b) => a + b, 0);
		place(band, x, size.rows - h, w, h);
		for (let k = c; k < c + band.span && k < columns.length; k += 1) bandHeights[k] = h;
	});
	columns.forEach((column, c) => {
		const rows = [];
		for (const slot of column.main) {
			if (/** @type {any} */ (slot).beside && rows.length) rows[rows.length - 1].push(slot);
			else rows.push([slot]);
		}
		if (column.bottom.length) rows.push(column.bottom);
		if (!rows.length) return;
		const items = rows.map((row) => {
			const sized = row.map((slot) => slot.height).filter((h) => h !== null && h !== undefined);
			return {
				sized: sized.length ? Math.max(.../** @type {number[]} */ (sized)) : null,
				def: Math.max(...row.map((slot) => sizeOf(slot.type).def[1])),
				min: Math.max(...row.map((slot) => sizeOf(slot.type).min[1])),
				fill: Math.max(...row.map((slot) => (isFill(slot.type) ? slot.grow || 1 : 0)))
			};
		});
		const heights = columnHeights(items, size.rows - bandHeights[c]);
		let y = 0;
		rows.forEach((row, r) => {
			const widths = distribute(
				cellsWide[c],
				row.map(() => 1)
			);
			let x = starts[c];
			row.forEach((slot, k) => {
				place(slot, x, y, widths[k], heights[r]);
				x += widths[k];
			});
			y += heights[r];
		});
	});
	return { cards };
}

/**
 * Une disposition posée sur la grille de l'écran : un plateau enregistré à une autre taille s'y met à
 * l'échelle, une disposition en colonnes y est convertie.
 * @template {{ type: string, height: number | null, grow: number, span: number, x?: number, y?: number, w?: number, h?: number }} S
 * @param {{ main: S[], bottom: S[], band: (S & { span: number }) | null, covered: boolean }[]} columns
 *   La disposition résolue (`resolveLayout`).
 * @param {{ columns?: string[], plateau?: { cols: number, rows: number } }} layout
 * @param {Size} grid
 * @param {(type: string) => boolean} isFill
 * @returns {{ cards: (S & Card)[] }}
 */
export function onPlateau(columns, layout, grid, isFill) {
	if (!layout.plateau) return fromColumns(columns, layout.columns ?? ['1fr'], grid, isFill);
	const from = layout.plateau;
	const cards = columns[0].main.map((slot) => {
		const { min } = sizeOf(slot.type);
		return /** @type {S & Card} */ ({
			...slot,
			x: slot.x ?? 0,
			y: slot.y ?? 0,
			w: slot.w ?? 1,
			h: slot.h ?? 1,
			minW: min[0],
			minH: min[1]
		});
	});
	const same = from.cols === grid.cols && from.rows === grid.rows;
	return { cards: same ? cards : scaleCards(cards, from, grid) };
}

/**
 * Les cartes d'une disposition en plateau, avec leur minimum : la forme que le moteur attend.
 * @template {{ type: string, x?: number, y?: number, w?: number, h?: number }} W
 * @param {W[]} widgets
 * @returns {(W & Card)[]}
 */
export function cardsOf(widgets) {
	return widgets.map((widget) => {
		const { min } = sizeOf(widget.type);
		return /** @type {W & Card} */ ({
			...widget,
			x: widget.x ?? 0,
			y: widget.y ?? 0,
			w: widget.w ?? min[0],
			h: widget.h ?? min[1],
			minW: min[0],
			minH: min[1]
		});
	});
}

/**
 * Le chemin inverse : les cartes sans les minimums ajoutés pour le moteur.
 * @template {Card} C
 * @param {C[]} cards
 */
export function widgetsOf(cards) {
	return cards.map(({ minW, minH, ...widget }) => widget);
}

/**
 * Ajoute une carte au plateau, à la place libre la plus haute puis la plus à gauche, en taille d'ajout
 * ou à son minimum. Une carte à onglets prend une identité à elle. `null` s'il n'y a de place nulle part.
 * @param {{ plateau: { cols: number, rows: number }, widgets: any[] }} layout
 * @param {string} type
 * @param {string[]} [tabs] Onglets d'une nouvelle carte à onglets.
 * @param {string[]} [sources] La source d'une carte posée en plus d'une autre du même type.
 */
export function addToPlateau(layout, type, tabs = [], sources = []) {
	/** @type {Record<string, any>} */
	const widget = { type };
	// Une deuxième carte du même type lit une autre source : elle la nomme.
	if (sources.length) widget.sources = [...sources];
	// Une carte à onglets, ou une deuxième carte Caméras sur la même source, prend une identité à elle :
	// sans elle, le fichier ne saurait pas laquelle est laquelle.
	const twin =
		!sources.length &&
		type === 'cameras' &&
		layout.widgets.some((other) => other.type === type && !other.sources?.length);
	if (type === 'tabs' || twin) {
		const taken = new Set(layout.widgets.map((other) => other.id));
		let rank = layout.widgets.filter((other) => other.type === type).length + 1;
		while (taken.has(`${type}-${rank}`)) rank += 1;
		widget.id = `${type}-${rank}`;
	}
	if (type === 'tabs') widget.tabs = [...tabs];
	const { min, def } = sizeOf(type);
	const next = addCard(
		cardsOf(layout.widgets),
		{ ...widget, x: 0, y: 0, w: def[0], h: def[1], minW: min[0], minH: min[1] },
		layout.plateau
	);
	return next ? { ...layout, widgets: widgetsOf(next) } : null;
}

/**
 * Pose une carte en (x, y) en faisant de la place. Les cartes qu'elle recouvre se décalent vers la
 * place libre la plus proche (souvent celle qu'elle vient de quitter), sinon rétrécissent du côté qui
 * leur laisse le plus de surface, sans passer sous leur minimum. Sur un plateau plein, la carte et
 * celle qu'elle recouvre le plus échangent leurs rectangles, chacune à la taille de l'autre. En
 * dernier recours, elle prend la place libre la plus proche.
 * @param {Card[]} cards @param {number} index @param {number} x @param {number} y @param {Size} size
 * @returns {{ cards: Card[], kind: 'none' | 'move' | 'make-room' | 'swap' | 'nearest' | 'blocked', moved?: number[], with?: number }}
 */
export function placeCard(cards, index, x, y, size) {
	const card = cards[index];
	if (!card) return { cards, kind: 'none' };
	if (card.locked) return { cards, kind: 'blocked' };
	x = Math.max(0, Math.min(size.cols - card.w, x));
	y = Math.max(0, Math.min(size.rows - card.h, y));
	if (x === card.x && y === card.y) return { cards, kind: 'none' };
	const target = { x, y, w: card.w, h: card.h };
	const work = fitMins(cards, size).map((c, i) => (i === index ? { ...c, x, y } : { ...c }));
	const hit = work
		.map((c, i) => ({ i, area: i === index ? 0 : overlapArea(c, target) }))
		.filter((item) => item.area > 0)
		.sort((a, b) => b.area - a.area)
		.map((item) => item.i);
	if (!hit.length) return { cards: restoreMins(work, cards), kind: 'move' };
	// Sur une carte verrouillée : rien ne lui fait de place, la carte prend la place libre la plus proche.
	if (hit.some((i) => cards[i].locked)) return moveCard(cards, index, x, y, size);
	/** Échange des rectangles avec la carte la plus recouverte ; `null` si l'une n'y tient pas. */
	const swapRects = () => {
		const other = cards[hit[0]];
		const swapped = cards.map((c, i) =>
			i === index
				? { ...c, x: other.x, y: other.y, w: other.w, h: other.h }
				: i === hit[0]
					? { ...c, x: card.x, y: card.y, w: card.w, h: card.h }
					: c
		);
		return fits(swapped, size)
			? { cards: swapped, kind: /** @type {const} */ ('swap'), with: hit[0] }
			: null;
	};
	// Une seule carte touchée, de la même taille : un échange se lit mieux qu'un décalage.
	if (hit.length === 1 && cards[hit[0]].w === card.w && cards[hit[0]].h === card.h) {
		return swapRects() ?? moveCard(cards, index, x, y, size);
	}
	const fallback = () => swapRects() ?? moveCard(cards, index, x, y, size);
	for (const i of hit) {
		const other = work[i];
		// Se décaler sans trop s'éloigner : à la distance d'une carte au plus.
		const spot = nearestFree(work, i, other, other.x, other.y, size);
		if (spot && spot.distance <= card.w + card.h) {
			work[i] = { ...other, x: spot.x, y: spot.y };
			continue;
		}
		const cut = trimAway(other, target);
		if (cut) {
			work[i] = cut;
			continue;
		}
		if (spot) {
			work[i] = { ...other, x: spot.x, y: spot.y };
			continue;
		}
		return fallback();
	}
	const next = restoreMins(work, cards);
	return fits(next, size) ? { cards: next, kind: 'make-room', moved: hit } : fallback();
}

/** @param {{ x: number, y: number, w: number, h: number }} a @param {{ x: number, y: number, w: number, h: number }} b */
function overlapArea(a, b) {
	const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
	const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
	return w > 0 && h > 0 ? w * h : 0;
}

/**
 * Le plus grand morceau d'une carte qui ne touche plus `target` : à gauche, à droite, au-dessus ou
 * au-dessous, à son minimum au moins. `null` s'il n'y en a pas.
 * @param {Card} card @param {{ x: number, y: number, w: number, h: number }} target
 */
function trimAway(card, target) {
	const options = [
		{ ...card, w: target.x - card.x },
		{ ...card, x: target.x + target.w, w: card.x + card.w - (target.x + target.w) },
		{ ...card, h: target.y - card.y },
		{ ...card, y: target.y + target.h, h: card.y + card.h - (target.y + target.h) }
	].filter((c) => c.w >= c.minW && c.h >= c.minH && !overlaps(c, target));
	if (!options.length) return null;
	return options.sort((a, b) => b.w * b.h - a.w * a.h)[0];
}

/**
 * Parmi les dispositions d'un desk (la principale, puis ses écrans), celle à afficher sur cette
 * grille : la plus proche en proportion, largeur et hauteur comptées à part. -1 si aucune n'est en
 * plateau (une disposition en colonnes se convertit alors).
 * @param {{ plateau?: { cols: number, rows: number } }[]} variants
 * @param {Size} grid
 */
export function pickVariant(variants, grid) {
	let best = -1;
	let distance = Infinity;
	variants.forEach((variant, i) => {
		if (!variant.plateau) return;
		const d =
			Math.abs(Math.log(variant.plateau.cols / grid.cols)) +
			Math.abs(Math.log(variant.plateau.rows / grid.rows));
		if (d < distance) {
			distance = d;
			best = i;
		}
	});
	return best;
}

/**
 * Le même écran, à 10 % près (deux cases au moins) : redimensionner un peu la fenêtre ne crée pas une
 * nouvelle disposition.
 * @param {{ cols: number, rows: number }} plateau
 * @param {Size} grid
 */
export function sameScreen(plateau, grid) {
	const near = (/** @type {number} */ a, /** @type {number} */ b) =>
		Math.abs(a - b) <= Math.max(2, b * 0.1);
	return near(plateau.cols, grid.cols) && near(plateau.rows, grid.rows);
}
