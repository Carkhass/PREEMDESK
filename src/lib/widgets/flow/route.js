/**
 * @typedef {{ left: number, right: number, top: number, bottom: number }} Rect
 * @typedef {{ from: string, to: string, tone?: string, dashed?: boolean, down?: boolean, duration: number, delay: number }} Link
 */

const CHAMFER = 6;
const PORT_GAP = 6;

/** Sur le demi-pixel : un trait de 1 px y reste net. @param {number} value */
const snap = (value) => Math.round(value) + 0.5;

/** @param {Rect} rect */
const middle = (rect) => (rect.top + rect.bottom) / 2;

/**
 * Trace les liens à angle droit, du bord droit de la source au bord gauche de la cible.
 * Chaque source a son propre couloir vertical, et une cible qui reçoit plusieurs liens
 * a un port par lien : deux traits ne se superposent jamais sur leur longueur.
 * @param {Record<string, Rect>} rects
 * @param {Link[]} links
 * @returns {(Link & { d: string })[]}
 */
export function routeLinks(rects, links) {
	const known = links.filter((link) => rects[link.from] && rects[link.to]);
	const bends = known.filter(
		(link) => Math.abs(middle(rects[link.from]) - middle(rects[link.to])) >= 1
	);

	// Couloirs : la source la plus basse d'abord, à répartir dans l'espace avant les cibles.
	const sources = [...new Set(bends.map((link) => link.from))].sort(
		(a, b) => middle(rects[b]) - middle(rects[a])
	);
	const start = Math.max(0, ...sources.map((id) => rects[id].right));
	const end = Math.min(...bends.map((link) => rects[link.to].left));
	/** @type {Record<string, number>} */
	const lanes = {};
	sources.forEach((id, i) => {
		lanes[id] = snap(start + ((end - start) * (i + 1)) / (sources.length + 1));
	});

	return known.map((link) => {
		const source = rects[link.from];
		const target = rects[link.to];
		const incoming = known.filter((other) => other.to === link.to);
		const offset = (incoming.indexOf(link) - (incoming.length - 1) / 2) * PORT_GAP;

		const x1 = Math.round(source.right);
		const y1 = snap(middle(source));
		const x2 = Math.round(target.left);
		const y2 = snap(middle(target) + offset);
		const lane = lanes[link.from];

		if (lane === undefined || y1 === y2) return { ...link, d: `M${x1} ${y1}H${x2}` };

		const dir = Math.sign(y2 - y1);
		const cut = Math.min(CHAMFER, Math.abs(y2 - y1) / 2);
		const d = [
			`M${x1} ${y1}`,
			`H${lane - cut}`,
			`L${lane} ${y1 + dir * cut}`,
			`V${y2 - dir * cut}`,
			`L${lane + cut} ${y2}`,
			`H${x2}`
		].join('');
		return { ...link, d };
	});
}
