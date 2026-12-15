/** Une case de compteur se lit le mieux deux fois plus large que haute : libellé, chiffre, détail. */
const TILE_RATIO = 2;

/**
 * Le nombre de colonnes qui donne aux compteurs les plus grandes cases dans la carte : une ligne dans une carte
 * large et basse, une colonne dans une carte haute et étroite, une grille entre les deux.
 * @param {number} count nombre de compteurs
 * @param {number} width largeur disponible
 * @param {number} height hauteur disponible
 */
export function counterColumns(count, width, height) {
	if (count < 2 || !width || !height) return Math.max(count, 1);
	let best = count;
	let bestSize = 0;
	for (let cols = 1; cols <= count; cols++) {
		const rows = Math.ceil(count / cols);
		const size = Math.min(width / cols / TILE_RATIO, height / rows);
		// À taille égale, la grille la moins trouée.
		if (size > bestSize + 0.5) {
			best = cols;
			bestSize = size;
		}
	}
	return best;
}
