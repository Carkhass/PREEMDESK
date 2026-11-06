/**
 * Le logo PREEMDESK en formes géométriques, pour le dessiner à toute taille sur un canvas. Les lettres
 * tiennent sur une grille de 100 unités de haut, penchées de 12° ; une tranche décalée les traverse
 * comme un signal qui saute.
 */

/** Le cadre du badge, aux angles coupés comme les cartes. */
export const FRAME = 'M-67 -34H748L778 -4V134H-37L-67 104Z';

/** Une lettre par chemin ; les creux (P, R, D) se dessinent par la règle « evenodd ». */
export const LETTERS = [
	'M 0 0 H 58 L 70 12 V 48 L 58 60 H 22 V 100 H 0 Z M 22 18 H 46 L 50 22 V 38 L 46 42 H 22 Z',
	'M 81 0 H 139 L 151 12 V 44 L 142 53 L 155 100 H 131 L 121 61 H 103 V 100 H 81 Z M 103 18 H 127 L 131 22 V 36 L 127 40 H 103 Z',
	'M 178 0 H 230 V 18 H 188 V 41 H 220 V 59 H 188 V 82 H 230 V 100 H 166 V 12 Z',
	'M 253 0 H 305 V 18 H 263 V 41 H 295 V 59 H 263 V 82 H 305 V 100 H 241 V 12 Z',
	'M 316 100 V 12 L 328 0 H 346 L 362 36 L 378 0 H 396 L 408 12 V 100 H 386 V 42 L 372 72 H 352 L 338 42 V 100 Z',
	'M 419 0 H 469 L 491 22 V 78 L 469 100 H 419 Z M 441 18 H 461 L 471 28 V 72 L 461 82 H 441 Z',
	'M 514 0 H 566 V 18 H 524 V 41 H 556 V 59 H 524 V 82 H 566 V 100 H 502 V 12 Z',
	'M 589 0 H 647 V 18 H 601 V 41 H 635 L 647 53 V 88 L 635 100 H 577 V 82 H 625 V 59 H 589 L 577 47 V 12 Z',
	'M 658 0 H 680 V 38 L 705 0 H 731 L 701 48 L 732 100 H 706 L 680 58 V 100 H 658 Z'
];

/** La tranche décalée : de 54 à 64, poussée de 10 unités. */
export const SLICE = { top: 54, bottom: 64, shift: 10 };
/** Les deux traits sous le nom, à droite du badge. */
export const UNDERLINE = [
	[628, 118, 110, 4],
	[608, 118, 12, 4]
];
/** Le contour en retrait, décalé vers le bas à droite. */
export const OFFSET = 8;
/** Inclinaison des lettres : skewX(-12°). */
export const SKEW = Math.tan((-12 * Math.PI) / 180);

/**
 * Transforme un chemin fait de M, H, V, L et Z en contours de points.
 * @param {string} d
 * @returns {[number, number][][]}
 */
export function parseOutline(d) {
	/** @type {[number, number][][]} */
	const shapes = [];
	/** @type {[number, number][]} */
	let current = [];
	let x = 0;
	let y = 0;
	for (const [, command, args] of d.matchAll(/([MHVLZ])([^MHVLZ]*)/g)) {
		const n = args
			.trim()
			.split(/[\s,]+/)
			.filter(Boolean)
			.map(Number);
		if (command === 'M') {
			if (current.length) shapes.push(current);
			[x, y] = n;
			current = [[x, y]];
		} else if (command === 'L') {
			[x, y] = n;
			current.push([x, y]);
		} else if (command === 'H') {
			x = n[0];
			current.push([x, y]);
		} else if (command === 'V') {
			y = n[0];
			current.push([x, y]);
		} else if (command === 'Z' && current.length) {
			shapes.push(current);
			current = [];
		}
	}
	if (current.length) shapes.push(current);
	return shapes;
}
