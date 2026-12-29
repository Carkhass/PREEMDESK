/**
 * Scène isométrique de la topologie : du SVG calculé à la main, sans bibliothèque. Elle ne bouge que
 * le temps d'un mouvement du curseur, puis ne coûte plus rien.
 *
 * @typedef {{ id: string, kind: string, name: string, state?: string, guest?: string | null, ram?: number | null, full?: number | null }} SceneNode
 * @typedef {{ from: string, to: string }} SceneLink
 * @typedef {SceneNode & { x: number, y: number, w: number, d: number, h: number, base: number, plate: boolean, onPlate: boolean, plateOf: string | null, level: number | null, color: string }} PlacedNode `plateOf` : le plateau (son hôte) où se pose un invité, et celui d'un hôte.
 */

import { KIND_LOGOS, LOGOS, logoOf } from '../services/logos.js';
import { t } from '#lib/i18n/t.js';
import { hostOfGuest } from '#lib/providers/graph.js';
import { routeTraces, splitOnFloor } from './traces.js';

/** Jusqu'où la scène se penche quand on la tire de haut en bas. */
const PITCH_MAX = 0.3;
/** Amorti du retour ; tenue en main, la scène suit de près. */
const DAMPING = 0.07;
const GRAB_DAMPING = 0.35;
/** Relâchée, la scène reprend son angle d'origine au bout de ce temps. */
export const RETURN_MS = 3000;
/** En deçà, un clic reste un clic ; au-delà, la scène tourne. */
const DRAG_PX = 4;
const ZOOM_MIN = 0.72;
const ZOOM_MAX = 1.65;
const ZOOM_STEP = 0.15;
const GUEST_W = 2.9;
const GUEST_D = 3.6;
const CELL_W = 4;
const CELL_D = 5.6;
const LABEL_WIDTH_PER_CHAR = 6.4;
/** De la ligne de base d'un libellé au milieu de ses lettres. */
const LABEL_MIDDLE_PX = 4;
const LABEL_LINE = 12;
const LABEL_TRIES = 3;
/** Le titre d'une zone (8,5 px, lettres espacées) : la largeur d'une lettre, sa marge aux bords. */
const TITLE_WIDTH_PER_CHAR = 6.4;
const TITLE_MARGIN = 6;
const TITLE_HEIGHT = 9;
/** Le logo du bloc visé, en hologramme : sa taille en unités, bornée en pixels. */
const LOGO_UNITS = 1.6;
const MIN_LOGO_PX = 16;
const MAX_LOGO_PX = 40;
const SVG = 'http://www.w3.org/2000/svg';
/** L'allée entre deux plateaux, quand plusieurs Proxmox ont chacun le leur. */
const PLATE_GAP = 3.2;

/** @type {Record<string, string>} */
const COLORS = {
	host: 'var(--acc)',
	guest: 'var(--acc)',
	internet: 'var(--d4)',
	clients: 'var(--d4)',
	device: 'var(--d3)',
	proxy: 'var(--sec)',
	dns: 'var(--sec)',
	tunnel: 'var(--sec)',
	router: 'var(--sec)',
	vpn: 'var(--sec)',
	nas: 'var(--d3)',
	broker: 'var(--d3)'
};
const NEUTRAL = 'var(--color-label)';
/** Sur le plateau, l'infrastructure passe devant : c'est elle qu'on cherche du regard. */
const FIRST_ON_PLATE = ['proxy', 'dns', 'broker'];

/**
 * Place les nœuds par zones : la bordure à gauche, l'hôte et ses invités au centre, le stockage et les
 * sorties à droite, les appareils devant.
 * @param {SceneNode[]} nodes
 * @returns {PlacedNode[]}
 */
export function layoutScene(nodes) {
	// Un plateau par hôte, l'un derrière l'autre : un invité d'un autre Proxmox (`pve-garage/205`) se pose sur
	// celui de sa source, les autres sur le premier.
	const hosts = nodes.filter((node) => node.kind === 'host');
	const first = hosts.find((node) => !node.id.includes('/')) ?? hosts[0];
	/** @param {SceneNode} node */
	const plateOf = (node) => {
		const own = hostOfGuest(node);
		return hosts.find((host) => host.id === own) ?? first;
	};
	const plates = hosts.map((host) => {
		const guests = nodes
			.filter((node) => node.guest && plateOf(node) === host)
			.sort(
				(a, b) =>
					Number(!FIRST_ON_PLATE.includes(a.kind)) - Number(!FIRST_ON_PLATE.includes(b.kind)) ||
					String(a.guest).localeCompare(String(b.guest), undefined, { numeric: true })
			);
		const cols = Math.max(2, Math.ceil(Math.sqrt(guests.length * 1.2)));
		const rows = Math.max(1, Math.ceil(guests.length / cols));
		return { host, guests, cols, w: cols * CELL_W + 0.9, d: rows * CELL_D + 1.4 };
	});
	const onPlate = new Set(plates.flatMap((plate) => plate.guests.map((guest) => guest.id)));
	const plateW = Math.max(0, ...plates.map((plate) => plate.w));
	const plateD =
		plates.reduce((sum, plate) => sum + plate.d, 0) + PLATE_GAP * Math.max(0, plates.length - 1);

	/**
	 * @param {SceneNode} node
	 * @param {number} x
	 * @param {number} y
	 * @param {number} w
	 * @param {number} d
	 * @param {number} h
	 * @param {Partial<PlacedNode>} [extra]
	 * @returns {PlacedNode}
	 */
	const place = (node, x, y, w, d, h, extra = {}) => ({
		...node,
		x,
		y,
		w,
		d,
		h,
		base: 0,
		plate: false,
		onPlate: false,
		plateOf: null,
		level: null,
		color: COLORS[node.kind] ?? NEUTRAL,
		...extra
	});

	/** @type {PlacedNode[]} */
	const placed = [];
	let top = 0;
	for (const { host, guests, cols, w, d } of plates) {
		placed.push(place(host, 0, top, w, d, 0.7, { plate: true, plateOf: host.id }));
		guests.forEach((guest, i) => {
			const ram = guest.ram ?? 30;
			placed.push(
				place(
					guest,
					0.6 + (i % cols) * CELL_W,
					top + 0.8 + Math.floor(i / cols) * CELL_D,
					GUEST_W,
					GUEST_D,
					1 + (ram / 100) * 3.2,
					{
						base: 0.7,
						onPlate: true,
						plateOf: host.id,
						level: guest.ram == null ? null : ram / 100
					}
				)
			);
		});
		top += d + PLATE_GAP;
	}

	const others = nodes.filter((node) => node.kind !== 'host' && !onPlate.has(node.id));
	/** @param {string[]} kinds */
	const ofKind = (kinds) => others.filter((node) => kinds.includes(node.kind));

	// Bordure : Internet tout à gauche, puis le tunnel et le routeur, puis le reste du réseau.
	const middleY = plateD / 2;
	ofKind(['internet', 'clients']).forEach((node, i, all) => {
		placed.push(place(node, -12.5, middleY + (i - all.length / 2) * 5 + 1, 2.4, 2.4, 1.2));
	});
	const edge = ofKind(['tunnel', 'router', 'proxy', 'dns']);
	edge.forEach((node, i) => {
		placed.push(
			place(
				node,
				-6.8,
				middleY + (i - edge.length / 2) * 4.4 + 0.6,
				3,
				3,
				node.kind === 'tunnel' ? 1.6 : 1.4
			)
		);
	});

	// Fond : stockage, sorties et messagerie, à droite du plateau.
	const back = ofKind(['nas', 'vpn', 'broker']);
	let backY = middleY - back.reduce((sum, node) => sum + (node.kind === 'nas' ? 7 : 4.5), 0) / 2;
	for (const node of back) {
		const isNas = node.kind === 'nas';
		placed.push(
			place(node, plateW + 3.5, backY, isNas ? 4 : 3, isNas ? 5.5 : 3, isNas ? 5 : 1.6, {
				level: isNas && node.full != null ? node.full / 100 : null
			})
		);
		backY += isNas ? 7 : 4.5;
	}

	// Devant : ce qui n'a pas de zone à soi (appareils, conteneurs déclarés). Leur rangée part de la colonne
	// de la box, à qui ils sont reliés : sa piste descend sans faire le tour de la scène.
	const front = others.filter(
		(node) =>
			!['internet', 'clients', 'tunnel', 'router', 'proxy', 'dns', 'nas', 'vpn', 'broker'].includes(
				node.kind
			)
	);
	front.forEach((node, i) => {
		placed.push(place(node, (edge.length ? -6.8 : 0) + i * 3.4, plateD + 2.4, 2.4, 2.4, 1));
	});
	return placed;
}

/**
 * Pistes de circuit imprimé (`traces.js`) : autour des blocs, sur le plateau de l'hôte jusqu'à l'invité
 * qu'elles servent. Les liens entre invités d'un même plateau, ou d'un invité à son hôte, ne se tracent
 * pas : ils seraient illisibles. Le routeur est relié à ce qui vit sur le réseau local.
 * @param {PlacedNode[]} placed
 * @param {SceneLink[]} links
 * @returns {{ from: PlacedNode, to: PlacedNode, path: [number, number][] }[]}
 */
export function sceneLinks(placed, links) {
	const byId = new Map(placed.map((node) => [node.id, node]));
	/** @param {PlacedNode | undefined} node */
	const onHost = (node) => !!node && (node.plate || node.onPlate);
	/** @param {PlacedNode} a @param {PlacedNode} b */
	const samePlate = (a, b) => onHost(a) && onHost(b) && a.plateOf === b.plateOf;
	/** @type {Map<string, [PlacedNode, PlacedNode]>} */
	const pairs = new Map();
	/**
	 * @param {PlacedNode | undefined} a
	 * @param {PlacedNode | undefined} b
	 */
	const add = (a, b) => {
		if (!a || !b || a === b || samePlate(a, b)) return;
		const key = [a.id, b.id].sort().join('|');
		if (!pairs.has(key)) pairs.set(key, [a, b]);
	};
	for (const link of links) add(byId.get(link.from), byId.get(link.to));

	const router = placed.find((node) => node.kind === 'router');
	if (router) {
		for (const node of placed) {
			if (!node.onPlate && node !== router && node.kind !== 'tunnel') add(router, node);
		}
	}
	return routeTraces(
		placed.filter((node) => !node.plate),
		[...pairs.values()],
		placed.filter((node) => node.plate)
	);
}

/**
 * Évite que deux étiquettes se chevauchent : la plus importante garde sa place, l'autre monte d'un
 * cran, et disparaît s'il n'y a plus de place. Le nom reste lisible dans la liste et sur la fiche.
 * @param {{ id: string, x: number, y: number, width: number, priority: number }[]} labels
 * @param {number} [line] Hauteur d'une étiquette, à l'échelle du texte.
 * @returns {Map<string, number | null>} Hauteur retenue de chaque étiquette, `null` si masquée.
 */
export function placeLabels(labels, line = LABEL_LINE) {
	/** @type {{ x: number, y: number, width: number }[]} */
	const taken = [];
	/** @type {Map<string, number | null>} */
	const result = new Map();
	// À importance égale, la plus basse d'abord : les autres montent, d'autant moins.
	for (const label of [...labels].sort((a, b) => b.priority - a.priority || b.y - a.y)) {
		let { y } = label;
		let free = false;
		for (let tries = 0; tries < LABEL_TRIES && !free; tries += 1) {
			free = !taken.some(
				(other) =>
					Math.abs(other.y - y) < line &&
					Math.abs(other.x - label.x) < (other.width + label.width) / 2
			);
			if (!free) y -= line;
		}
		if (free) {
			taken.push({ x: label.x, y, width: label.width });
			result.set(label.id, y);
		} else {
			result.set(label.id, null);
		}
	}
	return result;
}

/**
 * Garde le titre d'une zone entier dans la scène et hors de sa barre d'outils : à gauche d'elle s'il y tient,
 * sinon au-dessus.
 * @param {number} x Le début de sa ligne de base.
 * @param {number} y
 * @param {number} width
 * @param {{ w: number, h: number }} size
 * @param {{ x: number, y: number } | null} [tools] Le coin haut gauche de la barre, posée en bas à droite.
 * @returns {[number, number]}
 */
export function placeTitle(x, y, width, size, tools = null) {
	const max = (/** @type {number} */ right) => Math.max(TITLE_MARGIN, right - width - TITLE_MARGIN);
	const inX = Math.max(TITLE_MARGIN, Math.min(max(size.w), x));
	const inY = Math.max(TITLE_HEIGHT + 2, Math.min(size.h - TITLE_MARGIN, y));
	if (!tools || inX + width <= tools.x || inY <= tools.y) return [inX, inY];
	if (width + 2 * TITLE_MARGIN <= tools.x) return [max(tools.x), inY];
	return [inX, tools.y - TITLE_MARGIN];
}

/** @param {Element | null | undefined} element */
export function isStill(element) {
	return (
		Boolean(element?.closest('.still')) ||
		(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches)
	);
}

/**
 * @template {keyof SVGElementTagNameMap} K
 * @param {K} tag
 * @param {string} className
 * @param {Element} parent
 * @returns {SVGElementTagNameMap[K]}
 */
function make(tag, className, parent) {
	const element = document.createElementNS(SVG, tag);
	if (className) element.setAttribute('class', className);
	parent.append(element);
	return element;
}

/**
 * @param {SVGSVGElement} svg
 * @param {{ onhover: (id: string | null) => void, onpick: (id: string | null) => void, onzoom?: (zoom: number) => void }} events
 *   `onhover` : ce que le pointeur survole ; `onpick` : un clic sur un nœud (à côté, la carte s'en charge).
 */
export function createScene(svg, { onhover, onpick, onzoom }) {
	const stage = /** @type {HTMLElement} */ (svg.parentElement);
	const defs = make('defs', '', svg);
	const glowFilter = make('filter', '', defs);
	glowFilter.setAttribute('id', 'topo-soft-glow');
	glowFilter.setAttribute('x', '-30%');
	glowFilter.setAttribute('y', '-30%');
	glowFilter.setAttribute('width', '160%');
	glowFilter.setAttribute('height', '160%');
	make('feGaussianBlur', '', glowFilter).setAttribute('stdDeviation', '3.5');

	const groups = {
		grid: make('g', '', svg),
		zones: make('g', '', svg),
		links: make('g', '', svg),
		nodes: make('g', '', svg),
		// Les pastilles posées au sol, glissées après le plateau le plus proche à chaque tri des blocs.
		raised: document.createElementNS(SVG, 'g'),
		labels: make('g', '', svg),
		aim: make('g', '', svg)
	};
	const view = { yaw: 0, pitch: 0, targetYaw: 0, targetPitch: 0, zoom: 1, targetZoom: 1, frame: 0 };
	let size = { w: 0, h: 0 };
	/** @type {HTMLElement | null} */
	const toolbar = stage.querySelector('.stage-controls');
	/** @type {{ x: number, y: number } | null} */
	let tools = null;
	/** L'échelle du texte : 1 jusqu'à 1080p, puis celle de la page (les tailles en pixels d'ici la suivent). */
	let unit = 1;
	let fit = { s: 16, ox: 0, oy: 0 };
	let center = { x: 0, y: 0 };
	/** @type {PlacedNode[]} */
	let placed = [];
	/** @type {SceneLink[]} */
	let sourceLinks = [];
	let withLogos = false;
	/**
	 * @type {Map<string, {
	 *   g: SVGGElement,
	 *   shadow: SVGPolygonElement | null,
	 *   sides: SVGPolygonElement[],
	 *   top: SVGPolygonElement,
	 *   rim: SVGPolylineElement,
	 *   level: SVGPolygonElement | null,
	 *   slotLine: SVGLineElement | null,
	 *   bays: SVGPolygonElement[],
	 *   beacon: { ring: SVGEllipseElement, dot: SVGCircleElement } | null,
	 *   labelBox: SVGGElement,
	 *   labelPin: SVGLineElement | null,
	 *   labelBg: SVGRectElement,
	 *   label: SVGTextElement
	 * }>}
	 */
	let shapes = new Map();
	/**
	 * Zones nommées au sol (bordure, hyperviseurs, stockage/VPN).
	 * @type {{ poly: SVGPolygonElement, text: SVGTextElement, box: [number, number, number, number], titleAt: [number, number] }[]}
	 */
	let zoneShapes = [];
	/**
	 * Chaque piste en couches : au sol, sous les blocs ; sur chaque plateau qu'elle traverse, par-dessus lui et
	 * sous ses invités, avec ses vias (`raised`, par index de plateau) et une couche d'impulsion animée.
	 * @type {{ item: ReturnType<typeof sceneLinks>[number], runs: ReturnType<typeof splitOnFloor>, ground: SVGPathElement, groundPulse: SVGPathElement, raised: Map<number, SVGPathElement>, pads: SVGCircleElement[] }[]}
	 */
	let lines = [];
	/** Les pistes d'un plateau : glissées juste après lui, avant ses invités et sous un plateau plus proche. */
	/** @type {Map<string, SVGGElement>} */
	let plateLayers = new Map();
	/** Le module isolé : ses pistes et ses voisins restent allumés, le reste s'efface. */
	let focus = '';
	/** @type {{ line: SVGPolylineElement, a: number[], b: number[] }[]} */
	let grid = [];
	let signature = '';
	let order = '';
	let selected = '';

	/**
	 * @param {number} x
	 * @param {number} y
	 * @param {number} z
	 * @param {number} [yaw]
	 * @param {number} [pitch]
	 */
	function project(x, y, z, yaw = view.yaw, pitch = view.pitch) {
		const dx = x - center.x;
		const dy = y - center.y;
		const rx = dx * Math.cos(yaw) - dy * Math.sin(yaw);
		const ry = dx * Math.sin(yaw) + dy * Math.cos(yaw);
		return [(rx - ry) * 0.866, (rx + ry) * (0.5 + pitch) - z];
	}
	/**
	 * @param {number} x
	 * @param {number} y
	 * @param {number} z
	 */
	const toPx = (x, y, z) => {
		const [sx, sy] = project(x, y, z);
		const s = fit.s * view.zoom;
		return [
			sx * s + size.w / 2 + (fit.ox - size.w / 2) * view.zoom,
			sy * s + size.h / 2 + (fit.oy - size.h / 2) * view.zoom
		];
	};
	/** @param {number[][]} list */
	const points = (list) =>
		list
			.map(([x, y, z]) =>
				toPx(x, y, z)
					.map((value) => value.toFixed(1))
					.join(',')
			)
			.join(' ');

	/** Le cadrage tient la scène à son angle d'origine ; tournée à la main, elle peut déborder un moment. */
	function fitScene() {
		if (!placed.length || !size.w || !size.h) return;
		const xs = placed.flatMap((node) => [node.x, node.x + node.w]);
		const ys = placed.flatMap((node) => [node.y, node.y + node.d]);
		center = {
			x: (Math.min(...xs) + Math.max(...xs)) / 2,
			y: (Math.min(...ys) + Math.max(...ys)) / 2
		};
		const all = [];
		for (const node of placed) {
			const z = node.h + node.base + 1.6;
			for (const [x, y] of [
				[node.x, node.y],
				[node.x + node.w, node.y],
				[node.x, node.y + node.d],
				[node.x + node.w, node.y + node.d]
			]) {
				all.push(project(x, y, 0, 0, 0), project(x, y, z, 0, 0));
			}
		}
		const px = all.map((p) => p[0]);
		const py = all.map((p) => p[1]);
		const [x0, x1, y0, y1] = [Math.min(...px), Math.max(...px), Math.min(...py), Math.max(...py)];
		const s = Math.min((size.w - 36) / (x1 - x0), (size.h - 28) / (y1 - y0));
		fit = { s, ox: size.w / 2 - ((x0 + x1) / 2) * s, oy: size.h / 2 - ((y0 + y1) / 2) * s + 4 };
	}

	function buildGrid() {
		groups.grid.replaceChildren();
		groups.zones.replaceChildren();
		grid = [];
		zoneShapes = [];
		if (!placed.length) return;
		const xs = placed.flatMap((node) => [node.x, node.x + node.w]);
		const ys = placed.flatMap((node) => [node.y, node.y + node.d]);
		const [x0, x1] = [Math.min(...xs) - 2.5, Math.max(...xs) + 2.5];
		const [y0, y1] = [Math.min(...ys) - 2.5, Math.max(...ys) + 2.5];
		for (let x = x0; x <= x1; x += 3) {
			grid.push({ line: make('polyline', 'grid-line', groups.grid), a: [x, y0, 0], b: [x, y1, 0] });
		}
		for (let y = y0; y <= y1; y += 3) {
			grid.push({ line: make('polyline', 'grid-line', groups.grid), a: [x0, y, 0], b: [x1, y, 0] });
		}
		// Cadres de zones nommés au sol (évite le besoin d'une légende de couleurs séparée).
		/** @type {{ label: string, color: string, items: PlacedNode[], side?: 'top' | 'bottom' }[]} */
		const defsList = [
			{
				label: t('01 // BORDURE & ACCÈS'),
				color: 'var(--sec)',
				items: placed.filter(
					(n) =>
						!n.onPlate &&
						['internet', 'clients', 'tunnel', 'router', 'proxy', 'dns'].includes(n.kind)
				),
				side: 'top'
			},
			{
				label: t('02 // HYPERVISEURS'),
				color: 'var(--acc)',
				items: placed.filter((n) => n.plate),
				side: 'top'
			},
			{
				label: t('03 // STOCKAGE & VPN'),
				color: 'var(--d3)',
				items: placed.filter((n) => !n.onPlate && ['nas', 'vpn', 'broker'].includes(n.kind)),
				side: 'bottom'
			}
		];
		for (const def of defsList) {
			if (!def.items.length) continue;
			const pad = 1.1;
			const zx0 = Math.min(...def.items.map((n) => n.x)) - pad;
			const zy0 = Math.min(...def.items.map((n) => n.y)) - pad;
			const zx1 = Math.max(...def.items.map((n) => n.x + n.w)) + pad;
			const zy1 = Math.max(...def.items.map((n) => n.y + n.d)) + pad;
			const g = make('g', 'zone-frame', groups.zones);
			g.style.setProperty('--c', def.color);
			const poly = make('polygon', 'zone-poly', g);
			const text = make('text', 'zone-title', g);
			text.textContent = def.label;
			/** @type {[number, number]} */
			const titleAt = def.side === 'bottom' ? [zx1 + 0.3, zy1 + 0.8] : [zx0 + 0.3, zy0 - 0.55];
			zoneShapes.push({ poly, text, box: [zx0, zy0, zx1, zy1], titleAt });
		}
	}

	function buildShapes() {
		groups.nodes.replaceChildren();
		groups.labels.replaceChildren();
		shapes = new Map();
		order = '';
		for (const node of placed) {
			const g = make('g', 'node', groups.nodes);
			g.dataset.id = node.id;
			if (node.plate) g.classList.add('is-plate');
			const shadow = !node.onPlate ? make('polygon', 'shadow', g) : null;
			const sides = [0, 1, 2, 3].map(() => make('polygon', 'side', g));
			const top = make('polygon', 'top', g);
			const rim = make('polyline', 'rim', g);
			const level = node.level !== null && node.kind !== 'nas' ? make('polygon', 'level', g) : null;
			const slotLine = node.onPlate ? make('line', 'blade-slot', g) : null;
			const bays = node.kind === 'nas' ? [0, 1, 2, 3].map(() => make('polygon', 'nas-bay', g)) : [];
			const beacon =
				!node.onPlate && ['router', 'proxy', 'tunnel', 'vpn', 'dns'].includes(node.kind)
					? { ring: make('ellipse', 'net-ring', g), dot: make('circle', 'net-dot', g) }
					: null;
			const labelBox = make('g', node.plate ? 'label-box is-plate' : 'label-box', groups.labels);
			labelBox.style.setProperty('--c', node.color);
			const labelPin = !node.plate ? make('line', 'label-pin', labelBox) : null;
			const labelBg = make('rect', 'label-bg', labelBox);
			const label = make('text', 'label', labelBox);
			shapes.set(node.id, {
				g,
				shadow,
				sides,
				top,
				rim,
				level,
				slotLine,
				bays,
				beacon,
				labelBox,
				labelPin,
				labelBg,
				label
			});
		}
	}

	function buildLines() {
		groups.links.replaceChildren();
		groups.raised.replaceChildren();
		for (const layer of plateLayers.values()) layer.remove();
		const plates = placed.filter((node) => node.plate);
		plateLayers = new Map(plates.map((plate) => [plate.id, document.createElementNS(SVG, 'g')]));
		lines = sceneLinks(placed, sourceLinks).map((item) => {
			const runs = splitOnFloor(item.path, plates);
			const ground = make('g', 'trace', groups.links);
			const front = make('g', 'trace', groups.raised);
			/** @type {Map<number, SVGGElement>} */
			const layers = new Map();
			for (const { floor } of runs) {
				const layer = plateLayers.get(plates[floor]?.id);
				if (layer && !layers.has(floor)) layers.set(floor, make('g', 'trace', layer));
			}
			const ends = [runs[0], runs[runs.length - 1]];
			return {
				item,
				runs,
				ground: make('path', 'link', ground),
				groundPulse: make('path', 'link-pulse', ground),
				raised: new Map([...layers].map(([floor, layer]) => [floor, make('path', 'link', layer)])),
				pads: ends.map((run) => make('circle', 'pad', layers.get(run.floor) ?? front))
			};
		});
	}

	function paintStates() {
		for (const node of placed) {
			const shape = shapes.get(node.id);
			if (!shape) continue;
			shape.g.style.setProperty('--c', node.color);
			shape.g.classList.toggle('is-down', node.state === 'down');
			shape.g.classList.toggle('is-off', node.state === 'off');
			shape.g.classList.toggle('is-unwatched', Boolean(/** @type {any} */ (node).unwatched));
			shape.g.classList.toggle('selected', node.id === selected);
			shape.labelBox.style.setProperty(
				'--c',
				node.state === 'down'
					? 'var(--color-red)'
					: node.state === 'off' || /** @type {any} */ (node).unwatched
						? 'var(--color-label)'
						: node.color
			);
			shape.labelBox.classList.toggle('sel', node.id === selected);
			shape.labelBox.classList.toggle('down', node.state === 'down');
			shape.label.textContent = node.name.toUpperCase();
			shape.label.classList.toggle('down', node.state === 'down');
			shape.label.classList.toggle('sel', node.id === selected);
		}
		const focused = placed.find((node) => node.id === focus);
		/** @type {Set<string>} */
		const lit = new Set();
		for (const { item, ground, groundPulse, raised, pads } of lines) {
			const on = !focused || item.from === focused || item.to === focused;
			const down = item.from.state === 'down' || item.to.state === 'down';
			for (const part of [ground, groundPulse, ...raised.values(), ...pads]) {
				const group = /** @type {SVGGElement} */ (part.parentNode);
				group.style.setProperty('--c', item.to.color);
				group.classList.toggle('dim', !on);
				if (part === ground || raised.has(Number(part.dataset.floor ?? -1))) {
					part.classList.toggle('off', down);
				}
			}
			groundPulse.classList.toggle('off', down);
			for (const path of raised.values()) path.classList.toggle('off', down);
			if (focused && on) lit.add(item.from.id).add(item.to.id);
		}
		if (focused) lit.add(focused.id);
		for (const node of placed) {
			// L'hôte qu'on regarde garde ses invités ; un invité regardé garde son hôte.
			const on =
				!focused ||
				lit.has(node.id) ||
				(node.onPlate && focused.plate && node.plateOf === focused.id) ||
				(node.plate && focused.onPlate && focused.plateOf === node.id);
			const shape = shapes.get(node.id);
			shape?.g.classList.toggle('dim', !on);
			shape?.labelBox.classList.toggle('dim', !on);
		}
	}

	/** Reçoit de nouvelles données. La scène n'est recréée que si les machines ont changé. */
	function update(
		/** @type {SceneNode[]} */ nodes,
		/** @type {SceneLink[]} */ links,
		/** @type {boolean} */ logos = false
	) {
		placed = layoutScene(nodes);
		sourceLinks = links;
		withLogos = logos;
		const next = `${placed.map((node) => node.id).join()}#${links.map((l) => `${l.from}>${l.to}`).join()}`;
		if (next !== signature) {
			signature = next;
			fitScene();
			buildGrid();
			buildShapes();
			buildLines();
		} else {
			// Les pistes restent où elles sont ; leurs bouts reprennent l'état frais des nœuds.
			const byId = new Map(placed.map((node) => [node.id, node]));
			lines = lines.map(({ item, ...rest }) => ({
				...rest,
				item: {
					...item,
					from: byId.get(item.from.id) ?? item.from,
					to: byId.get(item.to.id) ?? item.to
				}
			}));
		}
		paintStates();
		draw();
	}

	function draw() {
		if (!placed.length || !size.w) return;
		const { yaw } = view;
		for (const { line, a, b } of grid) line.setAttribute('points', points([a, b]));
		for (const { poly, text, box, titleAt } of zoneShapes) {
			const [zx0, zy0, zx1, zy1] = box;
			poly.setAttribute(
				'points',
				points([
					[zx0, zy0, 0],
					[zx1, zy0, 0],
					[zx1, zy1, 0],
					[zx0, zy1, 0]
				])
			);
			let [tx, ty] = toPx(titleAt[0], titleAt[1], 0);
			// Une zone zoomée hors du cadre emporte son titre.
			const [mx, my] = toPx((zx0 + zx1) / 2, (zy0 + zy1) / 2, 0);
			if (mx > 0 && mx < size.w && my > 0 && my < size.h) {
				const width = (text.textContent ?? '').length * TITLE_WIDTH_PER_CHAR;
				[tx, ty] = placeTitle(tx, ty, width, size, tools);
			}
			text.setAttribute('x', tx.toFixed(1));
			text.setAttribute('y', ty.toFixed(1));
		}
		const plate = placed.find((node) => node.plate);
		const top = plate ? plate.base + plate.h : 0;
		/** @param {[number, number][]} list @param {number} z */
		const line = (list, z) =>
			'M' +
			list
				.map(([x, y]) =>
					toPx(x, y, z)
						.map((value) => value.toFixed(1))
						.join(' ')
				)
				.join('L');
		for (const { runs, ground, groundPulse, raised, pads } of lines) {
			const groundD = runs
				.filter((run) => !run.up)
				.map((run) => line(run.points, 0))
				.join('');
			ground.setAttribute('d', groundD);
			groundPulse.setAttribute('d', groundD);
			// Sur chaque plateau : ses bouts, et un via qui monte du sol à chaque passage de son bord.
			const vias = runs.slice(1).map((run, k) => {
				const [x, y] = run.points[0];
				const floor = run.up ? run.floor : runs[k].floor;
				return {
					floor,
					d: line(
						[
							[x, y],
							[x, y]
						],
						0
					).replace(
						/L.*/,
						'L' +
							toPx(x, y, top)
								.map((v) => v.toFixed(1))
								.join(' ')
					)
				};
			});
			for (const [floor, path] of raised) {
				path.setAttribute(
					'd',
					runs
						.filter((run) => run.floor === floor)
						.map((run) => line(run.points, top))
						.concat(vias.filter((via) => via.floor === floor).map((via) => via.d))
						.join('')
				);
			}
			const ends = [runs[0], runs[runs.length - 1]];
			ends.forEach((run, k) => {
				const [x, y] = k ? run.points[run.points.length - 1] : run.points[0];
				const [px, py] = toPx(x, y, run.up ? top : 0);
				pads[k].setAttribute('cx', px.toFixed(1));
				pads[k].setAttribute('cy', py.toFixed(1));
				pads[k].setAttribute('r', String(Math.max(1.5, Math.min(3.5, fit.s * view.zoom * 0.16))));
			});
		}

		// Du plus loin au plus proche ; les invités restent posés sur le plateau de l'hôte.
		/** @param {PlacedNode} node */
		const depth = (node) => {
			const dx = node.x + node.w / 2 - center.x;
			const dy = node.y + node.d / 2 - center.y;
			return dx * (Math.cos(yaw) + Math.sin(yaw)) + dy * (Math.cos(yaw) - Math.sin(yaw));
		};
		/** @param {PlacedNode} a @param {PlacedNode} b */
		const far = (a, b) => depth(a) - depth(b);
		const onPlate = placed.filter((node) => node.onPlate).sort(far);
		const sequence = placed
			.filter((node) => !node.onPlate)
			.sort(far)
			.flatMap((node) =>
				node.plate ? [node, ...onPlate.filter((guest) => guest.plateOf === node.id)] : [node]
			);
		const nextOrder = sequence.map((node) => node.id).join();
		if (nextOrder !== order) {
			order = nextOrder;
			for (const node of sequence) {
				const shape = shapes.get(node.id);
				if (shape) groups.nodes.append(shape.g);
				// Les pistes d'un plateau juste après lui ; les pastilles au sol après le dernier.
				const layer = plateLayers.get(node.id);
				if (layer) groups.nodes.append(layer, groups.raised);
			}
		}

		const normals = [
			[0, -1],
			[1, 0],
			[0, 1],
			[-1, 0]
		];
		/** @type {(Parameters<typeof placeLabels>[0][number] & { ax: number, ay: number, isPlate: boolean })[]} */
		const labels = [];
		for (const node of placed) {
			const shape = shapes.get(node.id);
			if (!shape) continue;
			const z0 = node.base;
			const z1 = z0 + node.h;
			const corners = [
				[node.x, node.y],
				[node.x + node.w, node.y],
				[node.x + node.w, node.y + node.d],
				[node.x, node.y + node.d]
			];
			if (shape.shadow) {
				const pad = 0.28;
				shape.shadow.setAttribute(
					'points',
					points([
						[node.x - pad, node.y - pad, 0],
						[node.x + node.w + pad, node.y - pad, 0],
						[node.x + node.w + pad, node.y + node.d + pad, 0],
						[node.x - pad, node.y + node.d + pad, 0]
					])
				);
			}
			let shown = -1;
			/** @type {number[]} */
			const visibleSides = [];
			shape.sides.forEach((side, i) => {
				const [ax, ay] = normals[i];
				const rx = ax * Math.cos(yaw) - ay * Math.sin(yaw);
				const ry = ax * Math.sin(yaw) + ay * Math.cos(yaw);
				const visible = rx + ry > 0;
				side.style.display = visible ? '' : 'none';
				if (!visible) return;
				visibleSides.push(i);
				side.classList.toggle('shade', rx > ry);
				if (shown === -1 || i === 2) shown = i;
				const [a, b] = [corners[i], corners[(i + 1) % 4]];
				side.setAttribute(
					'points',
					points([
						[a[0], a[1], z0],
						[b[0], b[1], z0],
						[b[0], b[1], z1],
						[a[0], a[1], z1]
					])
				);
			});
			shape.top.setAttribute('points', points(corners.map(([x, y]) => [x, y, z1])));
			// Liseré spéculaire sur les arêtes avant-haut visibles.
			if (visibleSides.length) {
				const rimPts = visibleSides.flatMap((i) => [corners[i], corners[(i + 1) % 4]]);
				const dedup = rimPts.filter(
					(p, idx) => idx === 0 || p[0] !== rimPts[idx - 1][0] || p[1] !== rimPts[idx - 1][1]
				);
				shape.rim.setAttribute('points', points(dedup.map(([x, y]) => [x, y, z1])));
			}
			// Détails matériels sur la face avant visible : baies NAS, jauge RAM + fente serveur, anneau réseau.
			if (shown !== -1) {
				const [a, b] = [corners[shown], corners[(shown + 1) % 4]];
				/** @param {number} t */
				const along = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
				if (shape.level && node.level !== null) {
					const fill = z0 + Math.max(0.2, node.h * node.level);
					const [m1, m2] = [along(0.08), along(0.24)];
					shape.level.setAttribute(
						'points',
						points([
							[m1[0], m1[1], z0 + 0.12],
							[m2[0], m2[1], z0 + 0.12],
							[m2[0], m2[1], fill],
							[m1[0], m1[1], fill]
						])
					);
				}
				if (shape.slotLine) {
					const [s1, s2] = [along(0.34), along(0.86)];
					const [x1, y1] = toPx(s1[0], s1[1], z1 - 0.32);
					const [x2, y2] = toPx(s2[0], s2[1], z1 - 0.32);
					shape.slotLine.setAttribute('x1', x1.toFixed(1));
					shape.slotLine.setAttribute('y1', y1.toFixed(1));
					shape.slotLine.setAttribute('x2', x2.toFixed(1));
					shape.slotLine.setAttribute('y2', y2.toFixed(1));
				}
				if (shape.bays.length) {
					const litBays = node.level == null ? 3 : Math.round(node.level * shape.bays.length);
					shape.bays.forEach((bay, k) => {
						const [p1, p2] = [along(0.14 + k * 0.2), along(0.26 + k * 0.2)];
						bay.setAttribute(
							'points',
							points([
								[p1[0], p1[1], z0 + 0.45],
								[p2[0], p2[1], z0 + 0.45],
								[p2[0], p2[1], z1 - 0.5],
								[p1[0], p1[1], z1 - 0.5]
							])
						);
						bay.classList.toggle('lit', k < litBays);
					});
				}
			}
			if (shape.beacon) {
				const [cx, cy] = toPx(node.x + node.w / 2, node.y + node.d / 2, z1);
				const rx = Math.max(5, Math.min(13, fit.s * view.zoom * 0.55));
				shape.beacon.ring.setAttribute('cx', cx.toFixed(1));
				shape.beacon.ring.setAttribute('cy', cy.toFixed(1));
				shape.beacon.ring.setAttribute('rx', rx.toFixed(1));
				shape.beacon.ring.setAttribute('ry', (rx * 0.54).toFixed(1));
				shape.beacon.dot.setAttribute('cx', cx.toFixed(1));
				shape.beacon.dot.setAttribute('cy', cy.toFixed(1));
				shape.beacon.dot.setAttribute('r', Math.max(1.5, rx * 0.24).toFixed(1));
			}
			// Hôte : ancré au coin avant-gauche du plateau pour ne jamais chevaucher les invités d'un plateau voisin.
			const width = (node.name.length * LABEL_WIDTH_PER_CHAR + 14) * unit;
			const [lx, ly] = node.plate
				? toPx(node.x + 0.15, node.y + node.d + 0.2, z1)
				: toPx(node.x + node.w / 2, node.y + node.d / 2, z1 + 0.55);
			const rawX = node.plate ? lx + width / 2 - 4 * unit : lx;
			const priority =
				node.id === selected
					? 4
					: node.state === 'down'
						? 3
						: node.plate
							? 2.5
							: node.onPlate
								? 1
								: 2;
			labels.push({
				id: node.id,
				x:
					rawX > 0 && rawX < size.w
						? Math.max(width / 2 + 2, Math.min(size.w - width / 2 - 2, rawX))
						: rawX,
				y: node.plate ? ly + 12 * unit : ly - 4 * unit,
				ax: lx,
				ay: ly,
				isPlate: node.plate,
				width,
				priority
			});
		}
		const pillH = 15 * unit;
		const heights = placeLabels(labels, pillH + 2 * unit);
		for (const label of labels) {
			const shape = shapes.get(label.id);
			if (!shape) continue;
			const y = heights.get(label.id);
			shape.labelBox.style.display = y == null ? 'none' : '';
			if (y != null) {
				const topY = y - pillH * 0.72;
				shape.labelBg.setAttribute('x', (label.x - label.width / 2).toFixed(1));
				shape.labelBg.setAttribute('y', topY.toFixed(1));
				shape.labelBg.setAttribute('width', label.width.toFixed(1));
				shape.labelBg.setAttribute('height', pillH.toFixed(1));
				shape.labelBg.setAttribute('rx', '1.5');
				shape.label.setAttribute('x', label.x.toFixed(1));
				shape.label.setAttribute('y', y.toFixed(1));
				if (shape.labelPin) {
					shape.labelPin.setAttribute('x1', label.ax.toFixed(1));
					shape.labelPin.setAttribute('y1', (label.ay + 2).toFixed(1));
					shape.labelPin.setAttribute('x2', label.x.toFixed(1));
					shape.labelPin.setAttribute('y2', (topY + pillH).toFixed(1));
				}
			}
		}
		drawAim();
	}

	/** Le réticule du scanner suit sa cible, et un trait la relie à la fiche. */
	function drawAim() {
		groups.aim.replaceChildren();
		const node = placed.find((item) => item.id === selected);
		if (!node) return;
		if (withLogos) drawHologram(node);
		// Le socle porte les invités : on le vise sur son nom, jamais en son milieu.
		const label = node.plate ? shapes.get(node.id)?.label : null;
		const [x, y] = label?.getAttribute('x')
			? [Number(label.getAttribute('x')), Number(label.getAttribute('y')) - LABEL_MIDDLE_PX * unit]
			: toPx(node.x + node.w / 2, node.y + node.d / 2, node.base + node.h / 2);
		const r = Math.max(
			14 * unit,
			Math.min(38 * unit, Math.max(node.w, node.d, node.h) * fit.s * view.zoom * 0.6)
		);
		const alert = node.state === 'down' ? ' alert' : '';
		const k = r + 8 * unit;
		const leaderY = Math.min(size.h - 10, 40);
		const leader = make('polyline', `leader${alert}`, groups.aim);
		leader.setAttribute(
			'points',
			node.plate
				? `${x + k},${y} ${size.w - 6},${y} ${size.w - 6},${leaderY} ${size.w},${leaderY}`
				: `${x + k},${y} ${x + k + 14},${leaderY} ${size.w},${leaderY}`
		);
		const reticle = make('g', `reticle${alert}`, groups.aim);
		const circle = make('circle', 'spin', reticle);
		circle.setAttribute('cx', String(x));
		circle.setAttribute('cy', String(y));
		circle.setAttribute('r', String(r));
		circle.setAttribute('stroke-dasharray', `${r * 0.9} ${r * 0.25}`);
		for (const [a, b, c, d] of [
			[-1, 0, -0.62, 0],
			[1, 0, 0.62, 0],
			[0, -1, 0, -0.62],
			[0, 1, 0, 0.62]
		]) {
			const line = make('line', '', reticle);
			line.setAttribute('x1', String(x + a * r));
			line.setAttribute('y1', String(y + b * r));
			line.setAttribute('x2', String(x + c * r));
			line.setAttribute('y2', String(y + d * r));
		}
		for (const [sx, sy] of [
			[-1, -1],
			[1, -1],
			[-1, 1],
			[1, 1]
		]) {
			const square = make('rect', '', reticle);
			square.setAttribute('x', String(x + sx * k - 2));
			square.setAttribute('y', String(y + sy * k - 2));
			square.setAttribute('width', '4');
			square.setAttribute('height', '4');
		}
	}

	/**
	 * Le logo du bloc visé, projeté au-dessus de son nom par un faisceau.
	 * @param {PlacedNode} node
	 */
	function drawHologram(node) {
		const label = shapes.get(node.id)?.label;
		if (!label) return;
		const px = Math.max(MIN_LOGO_PX, Math.min(MAX_LOGO_PX * unit, LOGO_UNITS * fit.s));
		const line = LABEL_LINE * unit;
		const foot = node.plate
			? [Number(label.getAttribute('x')), Number(label.getAttribute('y')) - line]
			: toPx(node.x + node.w / 2, node.y + node.d / 2, node.base + node.h);
		const [x, y] = foot;
		const high = Math.max(2, Number(label.getAttribute('y')) - line - 4 - px);
		const hologram = make('g', 'hologram', groups.aim);
		const dull =
			node.state === 'down'
				? 'var(--color-red)'
				: node.state === 'off' || /** @type {any} */ (node).unwatched
					? 'var(--color-label)'
					: '';
		hologram.style.setProperty('--c', dull || node.color);
		// Sur le plateau de l'hôte, éclairé à la couleur du logo, il est blanc.
		const solid = dull || (node.plate ? '#fff' : '');
		if (solid) hologram.style.setProperty('--logo', solid);
		const low = high + px * 0.6;
		make('polygon', '', hologram).setAttribute(
			'points',
			`${x - 2},${y} ${x + 2},${y} ${x + px / 2},${low} ${x - px / 2},${low}`
		);
		const logo = make('g', 'cw-logo', hologram);
		logo.setAttribute('transform', `translate(${x - px / 2} ${high}) scale(${px / 24})`);
		for (const shape of LOGOS[logoOf(node, KIND_LOGOS[node.kind])]) {
			make('path', shape[0], logo).setAttribute('d', shape.slice(2));
		}
	}

	/** Rotation et zoom amortis : elle ne s'anime que le temps d'un mouvement. */
	function animate() {
		if (view.frame) return;
		if (isStill(svg)) {
			view.yaw = view.pitch = view.targetYaw = view.targetPitch = 0;
			view.zoom = view.targetZoom;
			draw();
			return;
		}
		const step = () => {
			const damping = grab ? GRAB_DAMPING : DAMPING;
			view.yaw += (view.targetYaw - view.yaw) * damping;
			view.pitch += (view.targetPitch - view.pitch) * damping;
			view.zoom += (view.targetZoom - view.zoom) * 0.22;
			draw();
			const moving =
				Math.abs(view.targetYaw - view.yaw) > 0.001 ||
				Math.abs(view.targetPitch - view.pitch) > 0.001 ||
				Math.abs(view.targetZoom - view.zoom) > 0.001;
			if (!moving) view.zoom = view.targetZoom;
			view.frame = moving ? requestAnimationFrame(step) : 0;
		};
		view.frame = requestAnimationFrame(step);
	}
	/** @param {number} next */
	function setZoom(next) {
		const clamped = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, Math.round(next * 100) / 100));
		if (clamped === view.targetZoom) return false;
		view.targetZoom = clamped;
		onzoom?.(clamped);
		animate();
		return true;
	}
	/** @param {WheelEvent} event */
	function onwheel(event) {
		if (!event.deltaY) return;
		const delta = -Math.sign(event.deltaY) * 0.09;
		if (setZoom(view.targetZoom + delta)) event.preventDefault();
	}

	/** @param {EventTarget | null} target */
	const nodeUnder = (target) =>
		/** @type {SVGGElement | null | undefined} */ (
			/** @type {Element | null} */ (target)?.closest?.('.node')
		)?.dataset.id;

	/**
	 * À la souris, glisser fait tourner la scène : une largeur de carte pour un tour, de haut en bas pour la
	 * pencher. Relâchée, elle reprend son angle d'origine au bout de `RETURN_MS`. Un clic sans glisser
	 * choisit toujours un module. Au doigt, glisser reste le défilement de la page.
	 * @type {{ x: number, y: number, yaw: number, pitch: number, id: number, moved: boolean } | null}
	 */
	let grab = null;
	/** Le clic qui suit une rotation n'est pas un choix. */
	let dragged = false;
	/** @type {ReturnType<typeof setTimeout> | undefined} */
	let back;
	/** @param {PointerEvent} event */
	function ondown(event) {
		if ((event.button !== 0 && event.button !== 2) || event.pointerType !== 'mouse' || isStill(svg))
			return;
		dragged = false;
		grab = {
			x: event.clientX,
			y: event.clientY,
			yaw: view.targetYaw,
			pitch: view.targetPitch,
			id: event.pointerId,
			moved: false
		};
	}
	/** @param {MouseEvent} event */
	function oncontext(event) {
		event.preventDefault();
	}
	/** @param {PointerEvent} event */
	function onup(event) {
		if (!grab || event.pointerId !== grab.id) return;
		const { moved } = grab;
		grab = null;
		if (!moved) return;
		dragged = true;
		stage.classList.remove('grabbed');
		back = setTimeout(() => {
			// Le plus court chemin vers l'angle d'origine, même après plusieurs tours.
			const turns = Math.round(view.yaw / (2 * Math.PI)) * 2 * Math.PI;
			view.yaw -= turns;
			view.targetYaw = view.targetPitch = 0;
			animate();
		}, RETURN_MS);
	}
	/** @param {PointerEvent} event */
	function onmove(event) {
		// Relâchée hors de la scène avant de la tourner, la souris n'a rien dit : elle revient sans bouton.
		if (grab && event.pointerId === grab.id && !event.buttons) onup(event);
		if (grab && event.pointerId === grab.id) {
			if (!grab.moved) {
				if (Math.hypot(event.clientX - grab.x, event.clientY - grab.y) < DRAG_PX) {
					onhover(nodeUnder(event.target) ?? null);
					return;
				}
				grab.moved = true;
				clearTimeout(back);
				stage.classList.add('grabbed');
				stage.setPointerCapture(event.pointerId);
			}
			const box = stage.getBoundingClientRect();
			view.targetYaw = grab.yaw - ((event.clientX - grab.x) / box.width) * 2 * Math.PI;
			view.targetPitch = Math.max(
				-PITCH_MAX,
				Math.min(PITCH_MAX, grab.pitch + ((event.clientY - grab.y) / box.height) * PITCH_MAX * 2)
			);
			animate();
			return;
		}
		onhover(nodeUnder(event.target) ?? null);
	}
	function onleave() {
		if (!grab) onhover(null);
	}
	/** @param {MouseEvent} event */
	function onclick(event) {
		if (dragged) {
			// Ni choix ici, ni « clic dans le vide » pour la carte.
			dragged = false;
			event.stopPropagation();
			return;
		}
		const id = nodeUnder(event.target);
		if (id) onpick(id);
	}
	stage.addEventListener('pointerdown', ondown);
	stage.addEventListener('pointerup', onup);
	stage.addEventListener('pointercancel', onup);
	stage.addEventListener('pointermove', onmove);
	stage.addEventListener('pointerleave', onleave);
	stage.addEventListener('click', onclick);
	stage.addEventListener('contextmenu', oncontext);
	stage.addEventListener('wheel', onwheel, { passive: false });

	const observer = new ResizeObserver(() => {
		size = { w: stage.clientWidth, h: stage.clientHeight };
		tools = toolbar && { x: toolbar.offsetLeft, y: toolbar.offsetTop };
		unit = Math.max(1, parseFloat(getComputedStyle(document.documentElement).fontSize) / 16);
		fitScene();
		draw();
	});
	observer.observe(stage);
	// Elle s'élargit quand le zoom affiche son pourcentage.
	if (toolbar) observer.observe(toolbar);

	return {
		update,
		/** @param {string} id */
		select(id) {
			selected = id;
			paintStates();
			draw();
		},
		/** Isole un module et ses pistes ; `null` rallume tout. @param {string | null} id */
		isolate(id) {
			if ((id ?? '') === focus) return;
			focus = id ?? '';
			paintStates();
		},
		/** Zoom relatif par pas (boutons loupe − / +). @param {number} dir */
		zoomBy(dir) {
			setZoom(view.targetZoom + Math.sign(dir) * ZOOM_STEP);
		},
		/** Revient au cadrage automatique (100 %). */
		resetZoom() {
			setZoom(1);
		},
		destroy() {
			if (view.frame) cancelAnimationFrame(view.frame);
			clearTimeout(back);
			observer.disconnect();
			stage.removeEventListener('pointerdown', ondown);
			stage.removeEventListener('pointerup', onup);
			stage.removeEventListener('pointercancel', onup);
			stage.removeEventListener('pointermove', onmove);
			stage.removeEventListener('pointerleave', onleave);
			stage.removeEventListener('click', onclick);
			stage.removeEventListener('contextmenu', oncontext);
			stage.removeEventListener('wheel', onwheel);
		}
	};
}
