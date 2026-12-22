/** Largeur d'une colonne et de leur écart, en rem : 34 cases en donnent deux, 50 trois. */
const COLUMN_REM = 23;
export const COLUMN_GAP_REM = 1.25;

/** La hauteur d'un titre d'hôte, comptée en lignes d'invité. */
const TITLE = 0.85;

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
 * @returns {{ title: string | null, guest: G }[][]} `title` : l'hôte à nommer au-dessus de cet invité.
 */
export function guestColumns(guests, count, { titled = false, offline = 0 } = {}) {
	/** @param {number} limit */
	const fill = (limit) => {
		/** @type {{ title: string | null, guest: G }[][]} */
		const columns = [[]];
		let height = offline * TITLE;
		for (const guest of guests) {
			let column = columns[columns.length - 1];
			const titleOf = () =>
				titled && column.at(-1)?.guest.host !== guest.host ? (guest.host ?? '') : null;
			let title = titleOf();
			if (column.length && height + 1 + (title === null ? 0 : TITLE) > limit) {
				column = [];
				columns.push(column);
				height = 0;
				title = titleOf();
			}
			column.push({ title, guest });
			height += 1 + (title === null ? 0 : TITLE);
		}
		return columns;
	};
	let limit = guests.length / count;
	let columns = fill(limit);
	while (columns.length > count) columns = fill((limit += 0.25));
	return columns;
}
