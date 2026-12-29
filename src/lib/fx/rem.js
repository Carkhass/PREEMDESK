let size = 0;

/**
 * La taille racine en pixels, lue une fois par image : la relire entre deux écritures de style ferait recalculer
 * toute la page, une fois par carte.
 */
export function rootRem() {
	if (!size) {
		size = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
		requestAnimationFrame(() => (size = 0));
	}
	return size;
}
