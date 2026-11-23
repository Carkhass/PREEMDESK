/**
 * Fait suivre un tracé à un élément avec `transform`, que le navigateur anime hors du thread
 * principal. `offset-distance` donnerait le même rendu en recalculant les styles à chaque image.
 *
 * Le @keyframes garde son nom quand le tracé change : l'animation continue, sans repartir de zéro.
 * Rester en CSS laisse le réglage « animations » et prefers-reduced-motion la couper d'eux-mêmes.
 */

const CURVE_MIN_STEPS = 4;
const CURVE_MAX_STEPS = 60;
/** Une marche tous les 10 px environ : un point de 6 px suit la courbe sans angle visible. */
const CURVE_STEP_PX = 10;

/**
 * @param {number} ax
 * @param {number} ay
 * @param {number} bx
 * @param {number} by
 */
const distance = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);

/**
 * Transforme un tracé `M`/`L`/`C` en ligne brisée.
 * @param {string} d
 * @returns {[number, number][]}
 */
export function pathPoints(d) {
	/** @type {[number, number][]} */
	const points = [];
	for (const [, command, args] of d.matchAll(/([MLC])([^MLC]*)/g)) {
		const n = args
			.trim()
			.split(/[\s,]+/)
			.map(Number);
		if (n.some(Number.isNaN)) return [];
		if (command !== 'C') {
			points.push([n[0], n[1]]);
			continue;
		}
		const last = points.at(-1);
		if (!last) return [];
		const [x0, y0] = last;
		const [x1, y1, x2, y2, x3, y3] = n;
		const reach = distance(x0, y0, x1, y1) + distance(x1, y1, x2, y2) + distance(x2, y2, x3, y3);
		const steps = Math.min(
			CURVE_MAX_STEPS,
			Math.max(CURVE_MIN_STEPS, Math.ceil(reach / CURVE_STEP_PX))
		);
		for (let i = 1; i <= steps; i++) {
			const t = i / steps;
			const u = 1 - t;
			const a = u * u * u;
			const b = 3 * u * u * t;
			const c = 3 * u * t * t;
			const e = t * t * t;
			points.push([a * x0 + b * x1 + c * x2 + e * x3, a * y0 + b * y1 + c * y2 + e * y3]);
		}
	}
	return points;
}

/**
 * @param {string} name Stable pour un même élément : c'est ce qui évite de repartir de zéro.
 * @param {string} d Tracé `M`/`L`/`C`, en pixels depuis le coin haut gauche du parent.
 * @param {number} [until] Pourcentage où le trajet s'achève ; l'élément attend ensuite au bout.
 * @returns {string} Une règle @keyframes à vitesse constante, ou rien si le tracé n'a pas de longueur.
 */
export function motionKeyframes(name, d, until = 100) {
	// Chaque `M` ouvre un morceau : on y saute, sans parcourir le vide qui le sépare du précédent.
	const runs = d
		.split(/(?=M)/)
		.map(pathPoints)
		.filter((run) => run.length);
	const points = runs.flat();
	const jumps = new Set(runs.slice(0, -1).map((_, i) => runs.slice(0, i + 1).flat().length));
	const lengths = points.map((_, i) =>
		i && !jumps.has(i) ? distance(...points[i - 1], ...points[i]) : 0
	);
	const total = lengths.reduce((sum, length) => sum + length, 0);
	if (!total) return '';
	/** @param {[number, number]} point */
	const place = ([x, y]) => `{transform:translate(${x.toFixed(1)}px,${y.toFixed(1)}px)}`;
	let travelled = 0;
	const frames = points.map((point, i) => {
		travelled += lengths[i];
		// Le bond : un millième de pour cent après l'arrivée, sinon la même étape effacerait l'une des deux.
		const at = (travelled / total) * until + (jumps.has(i) ? 0.001 : 0);
		return `${at.toFixed(3)}%${place(point)}`;
	});
	if (until < 100) frames.push(`100%${place(points[points.length - 1])}`);
	return `@keyframes ${name}{${frames.join('')}}`;
}

/**
 * Balise à injecter avec `{@html}`. Le contenu n'est fait que de nombres et de noms du composant.
 * @param {string[]} rules
 */
export function keyframesStyle(rules) {
	const css = rules.filter(Boolean).join('');
	return css ? `<style>${css}</style>` : '';
}
