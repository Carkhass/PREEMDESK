import { t } from '#lib/i18n/t.js';

/**
 * Les gestes du mode édition sur le plateau, hors du DOM : le pointeur en cases, les bords tirés, et ce
 * que la barre d'édition en dit. Les placements eux-mêmes sont dans `plateau.js`.
 */

/** @typedef {'left' | 'right' | 'top' | 'bottom'} Edge */
/** @typedef {{ cols: number, rows: number }} Grid */
/** @typedef {{ x: number, y: number, w: number, h: number, minW: number, minH: number }} Card */

/**
 * Le pointeur, en cases du plateau (fractions comprises).
 * @param {{ clientX: number, clientY: number }} point
 * @param {{ rect: { left: number, top: number, width: number, height: number }, grid: Grid }} frame
 */
export const cellAt = (point, frame) => ({
	x: ((point.clientX - frame.rect.left) / frame.rect.width) * frame.grid.cols,
	y: ((point.clientY - frame.rect.top) / frame.rect.height) * frame.grid.rows
});

/**
 * Les bords tirés depuis `start` jusqu'à `now` (en cases) : de combien chacun fait grandir la carte.
 * @param {Card} base La carte au début du geste.
 * @param {Edge[]} edges Un bord, ou les deux d'un coin.
 * @param {{ x: number, y: number }} start
 * @param {{ x: number, y: number }} now
 * @returns {{ edge: Edge, delta: number }[]}
 */
export function edgeMoves(base, edges, start, now) {
	return edges.map((edge) => {
		const horizontal = edge === 'left' || edge === 'right';
		const shift = Math.round(horizontal ? now.x - start.x : now.y - start.y);
		return { edge, delta: edge === 'left' || edge === 'top' ? -shift : shift };
	});
}

/**
 * Pourquoi un bord s'arrête : le bord du plateau, le minimum de la carte, ou ses voisines.
 * @param {Card} card
 * @param {Edge} edge
 * @param {Grid} grid
 * @param {boolean} shrinking
 */
export function limitReason(card, edge, grid, shrinking) {
	if (shrinking) {
		return t('déjà à sa taille minimale ({w} × {h}).', {
			w: Math.min(card.minW, grid.cols),
			h: Math.min(card.minH, grid.rows)
		});
	}
	const atBorder =
		(edge === 'left' && card.x === 0) ||
		(edge === 'top' && card.y === 0) ||
		(edge === 'right' && card.x + card.w === grid.cols) ||
		(edge === 'bottom' && card.y + card.h === grid.rows);
	return atBorder
		? t('bord du plateau atteint.')
		: t('plus de place de ce côté, les voisines sont à leur taille minimale.');
}

/**
 * Ce que dit la barre pendant qu'un bord se tire : la taille, ou ce qui l'arrête.
 * @param {string} title
 * @param {{ cards: Card[], limited?: { edge: Edge, delta: number } | null }} result
 * @param {number} index
 * @param {Grid} grid
 */
export function resizeMessage(title, result, index, grid) {
	const card = result.cards[index];
	return result.limited
		? `${title} : ${limitReason(card, result.limited.edge, grid, result.limited.delta < 0)}`
		: t('{title} : {w} × {h} cases', { title, w: card.w, h: card.h });
}

/**
 * Ce que dit la barre pendant qu'une carte glisse vers (x, y), selon ce que `placeCard` a trouvé.
 * @param {string} title
 * @param {{ kind: string, with?: number, moved?: number[] }} outcome
 * @param {number} x
 * @param {number} y
 * @param {(index: number) => string} nameOf Le titre d'une autre carte, par son rang.
 */
export function dropMessage(title, outcome, x, y, nameOf) {
	if (outcome.kind === 'swap') {
		return t('{title} et {other} échangent leur place.', {
			title,
			other: outcome.with === undefined ? '' : nameOf(outcome.with)
		});
	}
	if (outcome.kind === 'make-room') {
		const shifted = (outcome.moved ?? []).map(nameOf);
		return t(
			{
				one: '{title} prend la place ; {shifted} se décale.',
				other: '{title} prend la place ; {shifted} se décalent.'
			},
			{ n: shifted.length, title, shifted: shifted.join(', ') }
		);
	}
	if (outcome.kind === 'nearest') {
		return t('{title} : la place visée est prise, elle ira à la place libre la plus proche.', {
			title
		});
	}
	if (outcome.kind === 'blocked')
		return t('{title} : pas de place ici, même en décalant les autres.', { title });
	return t('{title} : colonne {col}, rangée {row}', { title, col: x + 1, row: y + 1 });
}

/**
 * Suit le pointeur jusqu'au lâcher : `move` à chaque mouvement, `end(true)` au lâcher, `end(false)` si
 * le geste est annulé (pointeur ou fenêtre perdus, ou Échap quand `escape` est demandé). `end` vient une seule fois.
 * @param {{ move: (event: PointerEvent) => void, end: (kept: boolean) => void, escape?: boolean }} gesture
 * @returns {(kept: boolean) => void} Finit le geste tout de suite, sans effet s'il l'est déjà.
 */
export function followPointer({ move, end, escape = false }) {
	let done = false;
	const stop = (/** @type {boolean} */ kept) => {
		if (done) return;
		done = true;
		removeEventListener('pointermove', follow);
		removeEventListener('pointerup', up);
		removeEventListener('pointercancel', cancel);
		removeEventListener('lostpointercapture', cancel);
		removeEventListener('blur', cancel);
		removeEventListener('keydown', key);
		end(kept);
	};
	// Plus aucun bouton enfoncé : le lâcher a eu lieu hors de la fenêtre, sans `pointerup`.
	const follow = (/** @type {PointerEvent} */ moved) =>
		moved.buttons === 0 ? stop(true) : move(moved);
	const up = () => stop(true);
	const cancel = () => stop(false);
	const key = (/** @type {KeyboardEvent} */ pressed) => {
		if (escape && pressed.key === 'Escape') stop(false);
	};
	addEventListener('pointermove', follow);
	addEventListener('pointerup', up);
	addEventListener('pointercancel', cancel);
	addEventListener('lostpointercapture', cancel);
	addEventListener('blur', cancel);
	addEventListener('keydown', key);
	return stop;
}
