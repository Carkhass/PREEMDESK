/**
 * @typedef {{ left: number, right: number, top: number, bottom: number }} Rect
 * @typedef {{ from: string, to: string, kind: string, rate?: number | null, text?: string, down?: boolean }} Link
 */

const PORT_GAP = 5;
const THIN = 1.5;
const THICKEST = 14;
const LOUDEST_LOG = 4.5;
const LABEL_LINE = 11;
const LABEL_NEAR_X = 60;
const PACKET_LEVELS = 3;

/**
 * Épaisseur d'un lien : elle ne dit le débit que s'il a été mesuré. Sans mesure, trait fin.
 * @param {number | null | undefined} rate Octets par seconde.
 */
export function thickness(rate) {
	if (!rate || rate <= 0) return THIN;
	const kilobytes = Math.max(1, rate / 1024);
	return Math.min(THICKEST, THIN + Math.log10(kilobytes) * 2.8);
}

/**
 * Paquets d'un lien. Mesuré à zéro : rien ne circule, donc rien n'est dessiné. Sans mesure : un
 * petit paquet à vitesse neutre, qui dit que le lien existe sans rien affirmer sur son débit.
 * Par paliers : un débit qui varie un peu ne relance pas l'animation à chaque relevé.
 * @param {number | null | undefined} rate
 * @param {boolean} quiet Lien de contrôle (DNS, sauvegarde) : discret, même mesuré.
 * @returns {{ count: number, seconds: number, small: boolean }}
 */
export function packets(rate, quiet) {
	if (rate === 0) return { count: 0, seconds: 0, small: true };
	if (!rate) return { count: 1, seconds: quiet ? 5 : 3.8, small: true };
	const power = Math.min(1, Math.log10(Math.max(1, rate / 1024)) / LOUDEST_LOG);
	const level = Math.round(power * PACKET_LEVELS);
	return {
		count: quiet ? 1 : 1 + level,
		seconds: 3.6 - (level / PACKET_LEVELS) * 2.2,
		small: false
	};
}

/** @param {Rect} rect */
const middle = (rect) => (rect.top + rect.bottom) / 2;

/**
 * Trace les liens en courbes, de droite à gauche des blocs. Chaque lien a sa place au départ et à
 * l'arrivée : deux traits ne se superposent jamais sur leur longueur.
 * @template {Link} T
 * @param {Record<string, Rect>} rects
 * @param {T[]} links
 * @param {string[]} [quietKinds]
 */
export function routeLinks(rects, links, quietKinds = []) {
	const placed = links.filter((link) => rects[link.from] && rects[link.to]);

	/**
	 * Empile les liens sur un bord, chacun avec son épaisseur, centrés sur le bloc.
	 * @param {'from' | 'to'} end
	 * @param {'from' | 'to'} other
	 */
	function ports(end, other) {
		/** @type {Map<T, number>} */
		const result = new Map();
		for (const id of new Set(placed.map((link) => link[end]))) {
			const here = placed
				.filter((link) => link[end] === id)
				.sort((a, b) => middle(rects[a[other]]) - middle(rects[b[other]]));
			const rect = rects[id];
			const room = rect.bottom - rect.top - 2;
			const widths = here.map((link) => (link.down ? THIN : thickness(link.rate)));
			const wanted = widths.reduce((sum, width) => sum + width + PORT_GAP, -PORT_GAP);
			// Un petit bloc qui reçoit beaucoup de liens les resserre plutôt que de déborder.
			const gap =
				wanted > room && here.length > 1
					? Math.max(0, PORT_GAP - (wanted - room) / (here.length - 1))
					: PORT_GAP;
			let y =
				middle(rect) -
				(widths.reduce((sum, width) => sum + width, 0) + gap * (here.length - 1)) / 2;
			here.forEach((link, i) => {
				result.set(link, y + widths[i] / 2);
				y += widths[i] + gap;
			});
		}
		return result;
	}

	const starts = ports('from', 'to');
	const ends = ports('to', 'from');
	const routes = placed.map((link) => {
		const a = rects[link.from];
		const b = rects[link.to];
		const y1 = starts.get(link) ?? middle(a);
		const y2 = ends.get(link) ?? middle(b);
		// Un lien qui revient en arrière part par la gauche et arrive par la droite.
		const forward = b.left >= a.right;
		const x1 = forward ? a.right : a.left;
		const x2 = forward ? b.left : b.right;
		const bend = forward ? (x2 - x1) / 2 : -Math.max(40, Math.abs(x1 - x2) / 2);
		const width = link.down ? THIN : thickness(link.rate);
		return {
			...link,
			d: `M${x1.toFixed(1)} ${y1.toFixed(1)}C${(x1 + bend).toFixed(1)} ${y1.toFixed(1)} ${(x2 - bend).toFixed(1)} ${y2.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`,
			width,
			measured: link.rate != null,
			x: (x1 + x2) / 2,
			y: (y1 + y2) / 2 - width / 2 - 3,
			packets: link.down
				? { count: 0, seconds: 0, small: true }
				: packets(link.rate, quietKinds.includes(link.kind))
		};
	});
	return separateLabels(routes);
}

/**
 * Écarte les textes qui se chevauchent ; celui qui n'a plus de place n'est pas écrit.
 * @template {{ text?: string, x: number, y: number, down?: boolean }} R
 * @param {R[]} routes
 */
export function separateLabels(routes) {
	/** @type {{ x: number, y: number }[]} */
	const taken = [];
	const order = [...routes].sort((a, b) => a.y - b.y);
	const shown = new Map();
	for (const route of order) {
		if (!route.text || route.down) continue;
		let { y } = route;
		const clash = () =>
			taken.find(
				(other) => Math.abs(other.x - route.x) < LABEL_NEAR_X && Math.abs(other.y - y) < LABEL_LINE
			);
		for (let tries = 0; clash() && tries < 2; tries += 1) y += LABEL_LINE;
		if (clash()) continue;
		taken.push({ x: route.x, y });
		shown.set(route, y);
	}
	return routes.map((route) => ({
		...route,
		y: shown.get(route) ?? route.y,
		text: shown.has(route) ? route.text : ''
	}));
}
