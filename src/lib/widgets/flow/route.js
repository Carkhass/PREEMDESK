/**
 * @typedef {{ left: number, right: number, top: number, bottom: number }} Rect
 * @typedef {{ from: string, to: string, kind: string, rate?: number | null, text?: string, down?: boolean, forward?: number | null, back?: number | null }} Link
 */

const PORT_GAP = 5;
const THIN = 1.5;
const THICKEST = 14;
const LOUDEST_LOG = 4.5;
const LABEL_LINE = 11;
const LABEL_NEAR_X = 60;
/** La largeur d'un caractère des libellés (mono, 0,68rem, gras), pour savoir où tombe un texte. */
const LABEL_CHAR = 7;
const PACKET_LEVELS = 3;
/** Marge autour d'un bloc pour un trait qui passe à côté. */
const LANE_MARGIN = 6;
/** L'écart le plus étroit où un trait passe encore, entre deux blocs d'une colonne en quinconce. */
const TIGHT_LANE = 4;
const NO_PACKETS = { count: 0, seconds: 0, small: true };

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
 * Hauteur libre la plus proche de celle voulue, dans une colonne que le trait doit traverser.
 * @param {number} wanted
 * @param {Rect[]} blocks
 * @param {number} height Hauteur de la scène.
 */
function laneY(wanted, blocks, height) {
	/** @param {number} y */
	const isFree = (y) =>
		y >= LANE_MARGIN &&
		y <= height - LANE_MARGIN &&
		!blocks.some((block) => y > block.top - LANE_MARGIN && y < block.bottom + LANE_MARGIN);
	if (isFree(wanted)) return wanted;
	const sorted = [...blocks].sort((a, b) => a.top - b.top);
	// Une colonne serrée (en quinconce) n'a pas la marge : le milieu d'un écart suffit au trait.
	const middles = sorted
		.slice(1)
		.map((block, i) => ({ above: sorted[i].bottom, below: block.top }))
		.filter((gap) => gap.below - gap.above >= TIGHT_LANE)
		.map((gap) => (gap.above + gap.below) / 2);
	const free = blocks
		.flatMap((block) => [block.top - LANE_MARGIN, block.bottom + LANE_MARGIN])
		.filter(isFree)
		.concat(middles)
		.sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted));
	// Colonne trop serrée : le trait passe derrière, les blocs restent lisibles.
	return free[0] ?? wanted;
}

/**
 * Passages d'un lien qui saute des colonnes : il les traverse à plat, entre leurs blocs.
 * @param {{ x1: number, y1: number, x2: number, y2: number }} ends
 * @param {Rect[]} blocks Tous les blocs.
 * @param {number} height
 * @returns {{ left: number, right: number, y: number }[]}
 */
function lanes({ x1, y1, x2, y2 }, blocks, height) {
	const crossed = blocks.filter((block) => block.left >= x1 && block.right <= x2);
	// Un bloc dans un cadre traversé de part en part compte avec lui : le trait passe entre les cadres.
	const inFrame = (/** @type {Rect} */ block) =>
		crossed.some(
			(frame) =>
				frame !== block &&
				frame.left <= block.left &&
				frame.right >= block.right &&
				frame.top <= block.top &&
				frame.bottom >= block.bottom
		);
	/** @type {Map<number, Rect[]>} */
	const columns = new Map();
	for (const block of crossed) {
		if (inFrame(block)) continue;
		const key = Math.round(block.left);
		columns.set(key, [...(columns.get(key) ?? []), block]);
	}
	return [...columns.values()]
		.sort((a, b) => a[0].left - b[0].left)
		.map((column) => {
			const left = Math.min(...column.map((block) => block.left));
			const right = Math.max(...column.map((block) => block.right));
			// Une scène encore sans largeur, sur un desk masqué : pas de division par zéro.
			// Le trait est à sa hauteur d'arrivée en sortant de la dernière colonne qu'il traverse.
			const progress = x2 > x1 ? (right - x1) / (x2 - x1) : 0;
			return { left, right, y: laneY(y1 + (y2 - y1) * progress, column, height) };
		});
}

/**
 * Trace les liens en courbes, de droite à gauche des blocs. Chaque lien a sa place au départ et à
 * l'arrivée, et contourne les blocs qu'il croise en chemin. Les libellés restent à placer, selon ce
 * qu'on veut en montrer (`separateLabels`).
 * @template {Link} T
 * @param {Record<string, Rect>} rects
 * @param {T[]} links
 * @param {string[]} [quietKinds]
 * @param {number} [stageHeight] Sans elle, les traits restent sous le bloc le plus bas.
 */
export function traceLinks(rects, links, quietKinds = [], stageHeight) {
	const placed = links.filter((link) => rects[link.from] && rects[link.to]);
	const blocks = Object.values(rects);
	const height = stageHeight ?? Math.max(0, ...blocks.map((block) => block.bottom)) + LANE_MARGIN;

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
	return placed.map((link) => {
		const a = rects[link.from];
		const b = rects[link.to];
		const y1 = starts.get(link) ?? middle(a);
		const y2 = ends.get(link) ?? middle(b);
		// Un lien qui revient en arrière part par la gauche et arrive par la droite ; dans la même
		// colonne, il part et arrive par la droite, en arc.
		const forward = b.left >= a.right;
		const beside = !forward && b.left < a.right && b.right > a.left;
		const x1 = forward || beside ? a.right : a.left;
		const x2 = forward ? b.left : b.right;
		const bend = forward ? (x2 - x1) / 2 : -Math.max(40, Math.abs(x1 - x2) / 2);
		const arc = Math.max(24, Math.abs(y2 - y1) / 3);
		const width = link.down ? THIN : thickness(link.rate);
		const quiet = quietKinds.includes(link.kind);
		const passes = forward ? lanes({ x1, y1, x2, y2 }, blocks, height) : [];
		const twoWay = link.forward !== undefined;
		const label = passes[Math.floor((passes.length - 1) / 2)];

		let at = { x: x1, y: y1 };
		let d = `M${x1.toFixed(1)} ${y1.toFixed(1)}`;
		for (const stop of [...passes, { left: x2, right: x2, y: y2 }]) {
			const half = forward ? (stop.left - at.x) / 2 : beside ? arc : bend;
			const back = beside ? stop.left + arc : stop.left - half;
			d += `C${(at.x + half).toFixed(1)} ${at.y.toFixed(1)} ${back.toFixed(1)} ${stop.y.toFixed(1)} ${stop.left.toFixed(1)} ${stop.y.toFixed(1)}`;
			if (stop.right > stop.left) d += `L${stop.right.toFixed(1)} ${stop.y.toFixed(1)}`;
			at = { x: stop.right, y: stop.y };
		}

		return {
			...link,
			d,
			width,
			measured: link.rate != null,
			// Le bout du trait : un tronc s'y ramifie.
			endX: x2,
			endY: y2,
			x: label ? (label.left + label.right) / 2 : (x1 + x2) / 2,
			y: (label ? label.y : (y1 + y2) / 2) - width / 2 - 3,
			packets: link.down ? NO_PACKETS : packets(twoWay ? link.forward : link.rate, quiet),
			// Un retour sans mesure n'affirme rien : le trait porte déjà un paquet neutre.
			packetsBack:
				link.down || !twoWay || link.back == null ? NO_PACKETS : packets(link.back, quiet)
		};
	});
}

/**
 * @template {Link} T
 * @param {Record<string, Rect>} rects
 * @param {T[]} links
 * @param {string[]} [quietKinds]
 */
export function routeLinks(rects, links, quietKinds = []) {
	return separateLabels(traceLinks(rects, links, quietKinds));
}

/**
 * Écarte les textes qui se chevauchent, et ceux qui tomberaient sur un bloc : ils cherchent une place
 * juste en dessous, puis au-dessus ; celui qui n'en trouve pas n'est pas écrit, plutôt que caché.
 * @template {{ text?: string, x: number, y: number, down?: boolean }} R
 * @param {R[]} routes
 * @param {Rect[]} [boxes] Les blocs de la scène, dans le même repère.
 */
export function separateLabels(routes, boxes = []) {
	/** @type {{ x: number, y: number }[]} */
	const taken = [];
	const order = [...routes].sort((a, b) => a.y - b.y);
	const shown = new Map();
	for (const route of order) {
		if (!route.text || route.down) continue;
		// Le texte est centré sur `x`, sa ligne de base sur `y` : sa boîte, à peu près.
		const half = (route.text.length * LABEL_CHAR) / 2 + 2;
		/** @param {number} y */
		const onBox = (y) =>
			boxes.some(
				(box) =>
					route.x + half > box.left &&
					route.x - half < box.right &&
					y + 3 > box.top &&
					y - LABEL_LINE < box.bottom
			);
		/** @param {number} y */
		const clash = (y) =>
			onBox(y) ||
			taken.some(
				(other) => Math.abs(other.x - route.x) < LABEL_NEAR_X && Math.abs(other.y - y) < LABEL_LINE
			);
		const y = [0, 1, 2, -1, -2]
			.map((step) => route.y + step * LABEL_LINE)
			.find((candidate) => !clash(candidate));
		if (y === undefined) continue;
		taken.push({ x: route.x, y });
		shown.set(route, y);
	}
	return routes.map((route) => ({
		...route,
		y: shown.get(route) ?? route.y,
		text: shown.has(route) ? route.text : ''
	}));
}
