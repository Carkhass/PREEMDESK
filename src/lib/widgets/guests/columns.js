/** Largeur d'une colonne et de leur écart, en rem : 34 cases en donnent deux, 50 trois. */
const COLUMN_REM = 23;
export const COLUMN_GAP_REM = 1.25;

/** La hauteur d'un titre d'hôte et des marges de son socle, comptée en lignes d'invité. */
const TITLE = 1;

/**
 * Combien de colonnes tiennent dans une largeur.
 * @param {number} width En rem.
 */
export const columnsIn = (width) =>
	Math.max(1, Math.floor((width + COLUMN_GAP_REM) / (COLUMN_REM + COLUMN_GAP_REM)));

/**
 * Range les invités en colonnes, de haut en bas puis de gauche à droite, la plus haute la moins haute
 * possible. Un hôte coupé en deux reprend son titre en haut de la colonne suivante.
 * @template {{ host?: string }} G
 * @param {G[]} guests Groupés par hôte.
 * @param {number} count Le nombre de colonnes au plus.
 * @param {{ titled?: boolean, offline?: number }} [options] `titled` : chaque hôte a son titre ; `offline` : les
 * hôtes hors ligne, nommés en tête de la première colonne.
 * @returns {{ title: string | null, guests: G[] }[][]} Par colonne, un bloc par hôte (`title`, son nom).
 */
export function guestColumns(guests, count, { titled = false, offline = 0 } = {}) {
	/** @param {number} limit */
	const fill = (limit) => {
		/** @type {{ title: string | null, guests: G[] }[][]} */
		const columns = [[]];
		let height = offline * TITLE;
		for (const guest of guests) {
			const title = titled ? (guest.host ?? '') : null;
			let block = columns[columns.length - 1].at(-1);
			if (block && height + 1 + (block.title === title ? 0 : TITLE) > limit) {
				columns.push([]);
				height = 0;
				block = undefined;
			}
			if (!block || block.title !== title) {
				block = { title, guests: [] };
				columns[columns.length - 1].push(block);
				if (titled) height += TITLE;
			}
			block.guests.push(guest);
			height += 1;
		}
		return columns;
	};
	let limit = guests.length / count;
	let columns = fill(limit);
	while (columns.length > count) columns = fill((limit += 0.25));
	return columns;
}

/**
 * Des blocs entiers rangés en colonnes, dans l'ordre, la plus haute la moins haute possible.
 * @param {number[]} heights La hauteur de chaque bloc.
 * @param {number} count Le nombre de colonnes au plus.
 * @param {number} [initial] Hauteur déjà prise en tête de la première colonne (ex. hôtes hors ligne).
 * @returns {number[][]} Les blocs de chaque colonne, par leur rang.
 */
export function blockColumns(heights, count, initial = 0) {
	/** @param {number} limit */
	const fill = (limit) => {
		/** @type {number[][]} */
		const columns = [[]];
		let height = initial;
		heights.forEach((own, i) => {
			if (columns[columns.length - 1].length && height + own > limit) {
				columns.push([]);
				height = 0;
			}
			columns[columns.length - 1].push(i);
			height += own;
		});
		return columns;
	};
	let limit = Math.max(initial, ...heights);
	let columns = fill(limit);
	while (columns.length > count) columns = fill((limit += 0.5));
	return columns;
}
