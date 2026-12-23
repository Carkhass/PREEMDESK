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
 * `taken` évite que deux pistes PCB parallèles qui contournent la même colonne ne se superposent.
 * @param {number} wanted
 * @param {Rect[]} blocks
 * @param {number} height Hauteur de la scène.
 * @param {{ y: number, w: number }[]} [taken]
 * @param {number} [wireWidth]
 */
function laneY(wanted, blocks, height, taken = [], wireWidth = THIN, spaced = false) {
	const pad = spaced ? Math.max(12, wireWidth / 2 + 8) : Math.max(LANE_MARGIN, wireWidth / 2 + 3);
	const sep = spaced ? 12 : 5;
	/** @param {number} y */
	const collidesTaken = (y) =>
		taken.some((other) => Math.abs(y - other.y) < (other.w + wireWidth) / 2 + sep);
	/** @param {number} y */
	const isFree = (y, checkTaken = true) =>
		y >= pad &&
		y <= height - pad &&
		!blocks.some((block) => y > block.top - pad && y < block.bottom + pad) &&
		(!checkTaken || !collidesTaken(y));
	if (isFree(wanted)) return wanted;
	const sorted = [...blocks].sort((a, b) => a.top - b.top);
	// Une colonne serrée (en quinconce) n'a pas la marge : le milieu d'un écart suffit au trait.
	const middles = sorted
		.slice(1)
		.map((block, i) => ({ above: sorted[i].bottom, below: block.top }))
		.filter((gap) => gap.below - gap.above >= TIGHT_LANE)
		.map((gap) => (gap.above + gap.below) / 2);
	// Candidats de base + décalages parallèles généreux pour bien aérer les pistes PCB dans un même couloir.
	const anchors = [
		wanted,
		...blocks.flatMap((block) => [block.top - pad, block.bottom + pad]),
		...middles
	];
	const step = spaced ? 15 : 9;
	const offsets = taken.length
		? [
				0,
				-step,
				step,
				-step * 2,
				step * 2,
				-step * 3,
				step * 3,
				-step * 4,
				step * 4,
				-step * 5,
				step * 5
			]
		: [0];
	const candidates = anchors.flatMap((base) => offsets.map((d) => base + d));
	const clean = candidates
		.filter((y) => isFree(y, true))
		.sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted));
	if (clean.length) return clean[0];
	const fallback = anchors
		.filter((y) => isFree(y, false))
		.sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted));
	// Colonne trop serrée : le trait passe derrière, les blocs restent lisibles.
	return fallback[0] ?? wanted;
}

/**
 * Passages d'un lien qui saute des colonnes : il les traverse à plat, entre leurs blocs.
 * @param {{ x1: number, y1: number, x2: number, y2: number }} ends
 * @param {Rect[]} blocks Tous les blocs.
 * @param {number} height
 * @param {Map<number, { y: number, w: number }[]>} [usedLanes]
 * @param {number} [wireWidth]
 * @returns {{ left: number, right: number, y: number }[]}
 */
function lanes({ x1, y1, x2, y2 }, blocks, height, usedLanes, wireWidth = THIN) {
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
	const spaced = Boolean(usedLanes);
	return [...columns.values()]
		.sort((a, b) => a[0].left - b[0].left)
		.map((column) => {
			const left = Math.min(...column.map((block) => block.left));
			const right = Math.max(...column.map((block) => block.right));
			const colKey = Math.round(left / 16);
			const taken = usedLanes?.get(colKey) ?? [];
			// Une scène encore sans largeur, sur un desk masqué : pas de division par zéro.
			// Le trait est à sa hauteur d'arrivée en sortant de la dernière colonne qu'il traverse.
			const progress = x2 > x1 ? (right - x1) / (x2 - x1) : 0;
			const y = laneY(y1 + (y2 - y1) * progress, column, height, taken, wireWidth, spaced);
			if (usedLanes) usedLanes.set(colKey, [...taken, { y, w: wireWidth }]);
			return { left, right, y };
		});
}

/**
 * Segment PCB orthogonal avec chanfreins à 45° entre `(x1, y1)` et `(x2, y2)`, plié à l'abscisse `laneX`.
 * @param {number} x1
 * @param {number} y1
 * @param {number} x2
 * @param {number} y2
 * @param {number} laneX
 */
function pcbHop(x1, y1, x2, y2, laneX) {
	const dy = y2 - y1;
	if (Math.abs(dy) < 1.5) return `L${x2.toFixed(1)} ${y2.toFixed(1)}`;
	const sign = dy > 0 ? 1 : -1;
	const dir = x2 >= x1 ? 1 : -1;
	const c = Math.min(
		10,
		Math.abs(dy) / 2,
		Math.max(2, Math.abs(laneX - x1) * 0.65),
		Math.max(2, Math.abs(x2 - laneX) * 0.65)
	);
	return [
		`L${(laneX - dir * c).toFixed(1)} ${y1.toFixed(1)}`,
		`L${laneX.toFixed(1)} ${(y1 + sign * c).toFixed(1)}`,
		`L${laneX.toFixed(1)} ${(y2 - sign * c).toFixed(1)}`,
		`L${(laneX + dir * c).toFixed(1)} ${y2.toFixed(1)}`,
		`L${x2.toFixed(1)} ${y2.toFixed(1)}`
	].join('');
}

/**
 * Trace les liens en courbes (`bezier`, défaut) ou en pistes PCB biseautées à 45° (`pcb`), de droite
 * à gauche des blocs. Chaque lien a sa place au départ et à l'arrivée, et contourne les blocs qu'il
 * croise en chemin. Les libellés restent à placer, selon ce qu'on veut en montrer (`separateLabels`).
 * @template {Link} T
 * @param {Record<string, Rect>} rects
 * @param {T[]} links
 * @param {string[]} [quietKinds]
 * @param {number} [stageHeight] Sans elle, les traits restent sous le bloc le plus bas.
 * @param {{ style?: 'bezier' | 'pcb' }} [options]
 */
export function traceLinks(rects, links, quietKinds = [], stageHeight, options = {}) {
	const style = options.style ?? 'bezier';
	const placed = links.filter((link) => rects[link.from] && rects[link.to]);
	const blocks = Object.values(rects);
	const height = stageHeight ?? Math.max(0, ...blocks.map((block) => block.bottom)) + LANE_MARGIN;

	/**
	 * Empile les liens sur un bord, chacun avec son épaisseur, centrés sur le bloc.
	 * En mode PCB, si un bloc a trop de sorties (`end === 'from'`) pour tenir proprement sur son bord
	 * droit (ex. 6–7 sorties sur un bloc Caddy de 44 px), les sorties excédentaires basculent sur le
	 * bord inférieur (sous « Docker ») et descendent en escalier à 45° vers le couloir.
	 * @param {'from' | 'to'} end
	 * @param {'from' | 'to'} other
	 * @returns {Map<T, { x?: number, y: number, bottom?: boolean, drop?: number }>}
	 */
	function ports(end, other) {
		/** @type {Map<T, { x?: number, y: number, bottom?: boolean, drop?: number }>} */
		const result = new Map();
		for (const id of new Set(placed.map((link) => link[end]))) {
			const here = placed
				.filter((link) => link[end] === id)
				.sort((a, b) => middle(rects[a[other]]) - middle(rects[b[other]]));
			const rect = rects[id];
			const room = Math.max(8, rect.bottom - rect.top - 4);
			const baseGap = style === 'pcb' ? 11 : PORT_GAP;
			const minPcbGap = 7;

			// Débordement sur le bord inférieur en mode PCB uniquement pour les sorties avant trop nombreuses.
			let sideList = here;
			/** @type {T[]} */
			let bottomList = [];
			if (style === 'pcb' && end === 'from' && here.length > 3) {
				const forwardHere = here.filter((link) => rects[link.to].left >= rect.right);
				const avgW =
					here.reduce((s, l) => s + (l.down ? THIN : thickness(l.rate)), 0) / here.length;
				const maxSide = Math.max(2, Math.floor((room + minPcbGap) / (avgW + minPcbGap)));
				if (forwardHere.length === here.length && here.length > maxSide) {
					sideList = here.slice(0, maxSide);
					bottomList = here.slice(maxSide);
				}
			}

			const widths = sideList.map((link) => (link.down ? THIN : thickness(link.rate)));
			const wanted = widths.reduce((sum, width) => sum + width + baseGap, -baseGap);
			const gap =
				wanted > room && sideList.length > 1
					? Math.max(0, baseGap - (wanted - room) / (sideList.length - 1))
					: baseGap;
			let y =
				middle(rect) -
				(widths.reduce((sum, width) => sum + width, 0) + gap * (sideList.length - 1)) / 2;
			sideList.forEach((link, i) => {
				result.set(link, { y: y + widths[i] / 2 });
				y += widths[i] + gap;
			});

			if (bottomList.length) {
				const span = Math.max(12, rect.right - rect.left - 24);
				const stepX = Math.min(14, span / Math.max(1, bottomList.length));
				bottomList.forEach((link, i) => {
					// Du bord droit vers la gauche sous le bloc, avec une descente en escalier pour zéro croisement.
					const x = rect.right - 12 - i * stepX;
					const drop = 10 + i * 9;
					result.set(link, { x, y: rect.bottom, bottom: true, drop });
				});
			}
		}
		return result;
	}

	const starts = ports('from', 'to');
	const ends = ports('to', 'from');

	// Passe 1 : pré-enregistre les sorties sous bloc dans `usedLanes` pour qu'aucune piste qui
	// contourne ce bloc ne vienne se superposer à ses sorties inférieures.
	/** @type {Map<number, { y: number, w: number }[]>} */
	const usedLanes = new Map();
	if (style === 'pcb') {
		for (const link of placed) {
			const a = rects[link.from];
			const b = rects[link.to];
			const startPort = starts.get(link);
			if (!startPort?.bottom || b.left < a.right) continue;
			const colKey = Math.round(a.left / 16);
			const w = link.down ? THIN : thickness(link.rate);
			const y = a.bottom + (startPort.drop ?? 10);
			usedLanes.set(colKey, [...(usedLanes.get(colKey) ?? []), { y, w }]);
		}
	}
	const prepared = placed.map((link) => {
		const a = rects[link.from];
		const b = rects[link.to];
		const startPort = starts.get(link);
		const endPort = ends.get(link);
		const y1 = startPort?.y ?? middle(a);
		const y2 = endPort?.y ?? middle(b);
		const forward = b.left >= a.right;
		const beside = !forward && b.left < a.right && b.right > a.left;
		const fromBottom = Boolean(startPort?.bottom && forward);
		const drop = startPort?.drop ?? 10;
		const x1 = fromBottom ? (startPort?.x ?? a.right - 12) : forward || beside ? a.right : a.left;
		const x2 = forward ? b.left : b.right;
		const width = link.down ? THIN : thickness(link.rate);
		// Si le fil part du dessous du bloc, son couloir démarre juste à droite du bloc, à hauteur y1 + drop.
		const routeStartX = fromBottom ? a.right : x1;
		const routeStartY = fromBottom ? y1 + drop : y1;
		const passes = forward
			? lanes(
					{ x1: routeStartX, y1: routeStartY, x2, y2 },
					blocks,
					height,
					style === 'pcb' ? usedLanes : undefined,
					width
				)
			: [];
		const stops = [...passes, { left: x2, right: x2, y: y2 }];
		return {
			link,
			a,
			b,
			x1,
			y1,
			x2,
			y2,
			fromBottom,
			drop,
			routeStartX,
			routeStartY,
			forward,
			beside,
			width,
			passes,
			stops
		};
	});

	// En mode PCB, chaque tronçon vertical d'un même couloir reçoit son propre rail parallèle (y compris multi-sauts).
	/** @type {Map<string, { item: (typeof prepared)[number], step: number, y1: number }[]>} */
	const hopCorridors = new Map();
	if (style === 'pcb') {
		for (const item of prepared) {
			if (!item.forward) continue;
			let curX = item.routeStartX;
			let curY = item.routeStartY;
			item.stops.forEach((stop, step) => {
				if (Math.abs(stop.y - curY) >= 1.5) {
					const key = `${Math.round(curX / 24)}|${Math.round(stop.left / 24)}`;
					hopCorridors.set(key, [...(hopCorridors.get(key) ?? []), { item, step, y1: curY }]);
				}
				curX = stop.right;
				curY = stop.y;
			});
		}
		for (const group of hopCorridors.values()) {
			group.sort((one, two) => one.y1 - two.y1);
		}
	}

	return prepared.map((item) => {
		const {
			link,
			x1,
			y1,
			x2,
			y2,
			fromBottom,
			drop,
			routeStartX,
			routeStartY,
			forward,
			beside,
			width,
			passes,
			stops
		} = item;
		const bend = forward ? (x2 - x1) / 2 : -Math.max(40, Math.abs(x1 - x2) / 2);
		const arc = Math.max(24, Math.abs(y2 - y1) / 3);
		const quiet = quietKinds.includes(link.kind);
		const twoWay = link.forward !== undefined;
		const label = passes[Math.floor((passes.length - 1) / 2)];

		let at = { x: routeStartX, y: routeStartY };
		let d = `M${x1.toFixed(1)} ${y1.toFixed(1)}`;
		if (fromBottom) {
			// Sortie sous le bloc : descend de `drop` puis vire à 45° vers la droite jusqu'au bord droit.
			const c = Math.min(6, drop * 0.6, Math.max(2, (routeStartX - x1) * 0.6));
			d += `L${x1.toFixed(1)} ${(routeStartY - c).toFixed(1)}L${(x1 + c).toFixed(1)} ${routeStartY.toFixed(1)}L${routeStartX.toFixed(1)} ${routeStartY.toFixed(1)}`;
		}
		for (let s = 0; s < stops.length; s += 1) {
			const stop = stops[s];
			if (style === 'pcb') {
				if (beside) {
					const outX = Math.max(at.x, stop.left) + Math.min(28, arc);
					const dy = stop.y - at.y;
					const sign = dy >= 0 ? 1 : -1;
					const c = Math.min(8, Math.abs(dy) / 2, Math.max(3, outX - Math.max(at.x, stop.left)));
					d += [
						`L${(outX - c).toFixed(1)} ${at.y.toFixed(1)}`,
						`L${outX.toFixed(1)} ${(at.y + sign * c).toFixed(1)}`,
						`L${outX.toFixed(1)} ${(stop.y - sign * c).toFixed(1)}`,
						`L${(outX - c).toFixed(1)} ${stop.y.toFixed(1)}`,
						`L${stop.left.toFixed(1)} ${stop.y.toFixed(1)}`
					].join('');
				} else {
					const span = stop.left - at.x;
					let laneX = at.x + span / 2;
					if (forward && Math.abs(stop.y - at.y) >= 1.5) {
						const key = `${Math.round(at.x / 24)}|${Math.round(stop.left / 24)}`;
						const group = hopCorridors.get(key) ?? [];
						const idx = group.findIndex((entry) => entry.item === item && entry.step === s);
						if (group.length > 1 && idx >= 0) {
							const spread = Math.min(Math.abs(span) * 0.72, Math.max(16, group.length * 14));
							const startX = at.x + (span - spread) / 2;
							laneX = startX + (spread * idx) / (group.length - 1);
						}
					}
					d += pcbHop(at.x, at.y, stop.left, stop.y, laneX);
				}
			} else {
				const half = forward ? (stop.left - at.x) / 2 : beside ? arc : bend;
				const back = beside ? stop.left + arc : stop.left - half;
				d += `C${(at.x + half).toFixed(1)} ${at.y.toFixed(1)} ${back.toFixed(1)} ${stop.y.toFixed(1)} ${stop.left.toFixed(1)} ${stop.y.toFixed(1)}`;
			}
			if (stop.right > stop.left) d += `L${stop.right.toFixed(1)} ${stop.y.toFixed(1)}`;
			at = { x: stop.right, y: stop.y };
		}

		return {
			...link,
			d,
			width,
			measured: link.rate != null,
			startX: x1,
			startY: y1,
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
