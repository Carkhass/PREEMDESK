import { CARD_SIZES, PLATEAU_CELL_REM } from './plateau.js';

/**
 * La scène de la vue en étiquettes : les cartes ouvertes rangées en grille, qui la remplissent sans trou ni
 * défilement. Toutes les rangées ont la même hauteur ; une carte large (Services, Flux…) prend deux colonnes ;
 * la dernière carte d'une rangée s'étire jusqu'au bord. Le nombre de colonnes est celui où chaque carte est la
 * plus proche de sa taille d'ajout, sans passer sous sa taille minimale. Si aucune grille ne tient, la carte
 * ouverte le plus tôt (et non gardée) se ferme, et on recommence.
 * @typedef {{ key: string, type: string }} SceneCard
 * @typedef {{ key: string, x: number, y: number, w: number }} Placed
 * @typedef {{ columns: number, rows: number, items: Placed[], closed: string[] }} SceneLayout
 */

/** Une carte au moins aussi large que ceci, en cases, prend deux colonnes. */
const WIDE_CELLS = 30;

/**
 * @param {SceneCard[]} cards Dans l'ordre d'ouverture, la plus ancienne d'abord.
 * @param {{ width: number, height: number, rem: number, gap?: number, bar?: number }} box La scène en pixels ;
 *   `gap` entre deux cartes, `bar` la barre au-dessus de chaque carte (en pixels).
 * @param {string[]} [pinned] Les cartes gardées : fermées en dernier.
 * @returns {SceneLayout}
 */
export function sceneLayout(cards, box, pinned = []) {
	const cell = PLATEAU_CELL_REM * box.rem;
	const gap = box.gap ?? 0;
	const bar = box.bar ?? 0;
	let shown = [...cards];
	/** @type {string[]} */
	const closed = [];
	while (shown.length) {
		const best = bestGrid(shown, box.width, box.height, cell, gap, bar);
		if (best) return { ...best, closed };
		// Rien ne tient : la plus ancienne non gardée s'en va, ou la plus ancienne tout court.
		const out = shown.find((card) => !pinned.includes(card.key)) ?? shown[0];
		closed.push(out.key);
		shown = shown.filter((card) => card !== out);
	}
	return { columns: 1, rows: 1, items: [], closed };
}

/**
 * @param {SceneCard[]} cards
 * @param {number} width
 * @param {number} height
 * @param {number} cell
 * @param {number} gap
 * @param {number} bar
 */
function bestGrid(cards, width, height, cell, gap, bar) {
	/** @type {{ columns: number, rows: number, items: Placed[], score: number } | null} */
	let best = null;
	for (let columns = 1; columns <= cards.length * 2; columns++) {
		const { items, rows } = place(cards, columns);
		const colWidth = (width - gap * (columns - 1)) / columns;
		const rowHeight = (height - gap * (rows - 1)) / rows - bar;
		if (colWidth <= 0 || rowHeight <= 0) break;
		let score = Infinity;
		let fits = true;
		for (const item of items) {
			const size = CARD_SIZES[cards.find((card) => card.key === item.key)?.type ?? ''] ?? {
				min: [10, 5],
				def: [18, 10]
			};
			const w = item.w * colWidth + (item.w - 1) * gap;
			if (w < size.min[0] * cell || rowHeight < size.min[1] * cell) {
				fits = false;
				break;
			}
			score = Math.min(score, w / (size.def[0] * cell), rowHeight / (size.def[1] * cell));
		}
		// À score égal, moins de colonnes : des cartes plus larges que hautes se lisent mieux.
		if (fits && (!best || score > best.score + 1e-9)) best = { columns, rows, items, score };
	}
	if (!best) return null;
	const { score: _, ...layout } = best;
	return layout;
}

/**
 * Range les cartes ligne par ligne ; une carte large qui ne tient plus au bout d'une ligne passe à la suivante, et
 * la carte d'avant s'étire jusqu'au bord. La dernière rangée s'étire aussi : aucun trou.
 * @param {SceneCard[]} cards
 * @param {number} columns
 * @returns {{ items: Placed[], rows: number }}
 */
function place(cards, columns) {
	/** @type {Placed[]} */
	const items = [];
	let x = 0;
	let y = 0;
	for (const card of cards) {
		const wide = (CARD_SIZES[card.type]?.def[0] ?? 0) >= WIDE_CELLS;
		const span = Math.min(wide ? 2 : 1, columns);
		if (x + span > columns) {
			items[items.length - 1].w += columns - x;
			x = 0;
			y += 1;
		}
		items.push({ key: card.key, x, y, w: span });
		x += span;
		if (x === columns) {
			x = 0;
			y += 1;
		}
	}
	if (x > 0) items[items.length - 1].w += columns - x;
	return { items, rows: y + (x > 0 ? 1 : 0) };
}
