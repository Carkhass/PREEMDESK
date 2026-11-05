/**
 * Scène isométrique de la topologie : du SVG calculé à la main, sans bibliothèque. Elle ne bouge que
 * le temps d'un mouvement du curseur, puis ne coûte plus rien.
 *
 * @typedef {{ id: string, kind: string, name: string, state?: string, guest?: string | null, ram?: number | null, full?: number | null }} SceneNode
 * @typedef {{ from: string, to: string }} SceneLink
 * @typedef {SceneNode & { x: number, y: number, w: number, d: number, h: number, base: number, plate: boolean, onPlate: boolean, level: number | null, color: string }} PlacedNode
 */

const YAW_MAX = (12 * Math.PI) / 180;
const PITCH_MAX = 0.04;
const DAMPING = 0.07;
const GUEST_W = 2.9;
const GUEST_D = 3.6;
const CELL_W = 4;
const CELL_D = 5.6;
const LABEL_WIDTH_PER_CHAR = 6.4;
/** De la ligne de base d'un libellé au milieu de ses lettres. */
const LABEL_MIDDLE_PX = 4;
const LABEL_LINE = 12;
const LABEL_TRIES = 3;
const SVG = 'http://www.w3.org/2000/svg';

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
	const host = nodes.find((node) => node.kind === 'host');
	const guests = host
		? nodes
				.filter((node) => node.guest)
				.sort(
					(a, b) =>
						Number(!FIRST_ON_PLATE.includes(a.kind)) - Number(!FIRST_ON_PLATE.includes(b.kind)) ||
						Number(a.guest) - Number(b.guest)
				)
		: [];
	const onPlate = new Set(guests.map((guest) => guest.id));
	const cols = Math.max(2, Math.ceil(Math.sqrt(guests.length * 1.2)));
	const rows = Math.max(1, Math.ceil(guests.length / cols));
	const plateW = cols * CELL_W + 0.9;
	const plateD = rows * CELL_D + 1.4;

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
		level: null,
		color: COLORS[node.kind] ?? NEUTRAL,
		...extra
	});

	/** @type {PlacedNode[]} */
	const placed = [];
	if (host) placed.push(place(host, 0, 0, plateW, plateD, 0.7, { plate: true }));
	guests.forEach((guest, i) => {
		const ram = guest.ram ?? 30;
		placed.push(
			place(
				guest,
				0.6 + (i % cols) * CELL_W,
				0.8 + Math.floor(i / cols) * CELL_D,
				GUEST_W,
				GUEST_D,
				1 + (ram / 100) * 3.2,
				{ base: 0.7, onPlate: true, level: guest.ram == null ? null : ram / 100 }
			)
		);
	});

	const others = nodes.filter((node) => node !== host && !onPlate.has(node.id));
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

	// Devant : ce qui n'a pas de zone à soi (appareils, conteneurs déclarés).
	const front = others.filter(
		(node) =>
			!['internet', 'clients', 'tunnel', 'router', 'proxy', 'dns', 'nas', 'vpn', 'broker'].includes(
				node.kind
			)
	);
	front.forEach((node, i) => {
		placed.push(place(node, i * 3.4, plateD + 2.4, 2.4, 2.4, 1));
	});
	return placed;
}

/**
 * Traits au sol : les liens entre invités d'un même plateau seraient illisibles, ils sont rapportés
 * à l'hôte. Le routeur est relié à ce qui vit sur le réseau local.
 * @param {PlacedNode[]} placed
 * @param {SceneLink[]} links
 * @returns {{ from: PlacedNode, to: PlacedNode, path: [number, number][] }[]}
 */
export function sceneLinks(placed, links) {
	const byId = new Map(placed.map((node) => [node.id, node]));
	const host = placed.find((node) => node.plate);
	/** @param {string} id */
	const anchor = (id) => {
		const node = byId.get(id);
		return node?.onPlate ? host : node;
	};
	/** @type {Map<string, [PlacedNode, PlacedNode]>} */
	const pairs = new Map();
	/**
	 * @param {PlacedNode | undefined} a
	 * @param {PlacedNode | undefined} b
	 */
	const add = (a, b) => {
		if (!a || !b || a === b) return;
		const key = [a.id, b.id].sort().join('|');
		if (!pairs.has(key)) pairs.set(key, [a, b]);
	};
	for (const link of links) add(anchor(link.from), anchor(link.to));

	const router = placed.find((node) => node.kind === 'router');
	if (router) {
		for (const node of placed) {
			if (!node.onPlate && node !== router && node.kind !== 'tunnel') add(router, node);
		}
	}
	return [...pairs.values()].map(([from, to]) => {
		/** @param {PlacedNode} node */
		const center = (node) => [node.x + node.w / 2, node.y + node.d / 2];
		const [ax, ay] = center(from);
		const [bx, by] = center(to);
		return {
			from,
			to,
			path: /** @type {[number, number][]} */ ([
				[ax, ay],
				[bx, ay],
				[bx, by]
			])
		};
	});
}

/**
 * Évite que deux étiquettes se chevauchent : la plus importante garde sa place, l'autre monte d'un
 * cran, et disparaît s'il n'y a plus de place. Le nom reste lisible dans la liste et sur la fiche.
 * @param {{ id: string, x: number, y: number, width: number, priority: number }[]} labels
 * @returns {Map<string, number | null>} Hauteur retenue de chaque étiquette, `null` si masquée.
 */
export function placeLabels(labels) {
	/** @type {{ x: number, y: number, width: number }[]} */
	const taken = [];
	/** @type {Map<string, number | null>} */
	const result = new Map();
	for (const label of [...labels].sort((a, b) => b.priority - a.priority)) {
		let { y } = label;
		let free = false;
		for (let tries = 0; tries < LABEL_TRIES && !free; tries += 1) {
			free = !taken.some(
				(other) =>
					Math.abs(other.y - y) < LABEL_LINE &&
					Math.abs(other.x - label.x) < (other.width + label.width) / 2
			);
			if (!free) y -= LABEL_LINE;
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
 * @param {{ onhover: (id: string | null) => void, onpick: (id: string | null) => void }} events
 *   `onhover` : ce que le pointeur survole ; `onpick` : un clic, sur un nœud ou à côté (`null`).
 */
export function createScene(svg, { onhover, onpick }) {
	const stage = /** @type {HTMLElement} */ (svg.parentElement);
	const groups = {
		grid: make('g', '', svg),
		links: make('g', '', svg),
		nodes: make('g', '', svg),
		labels: make('g', '', svg),
		aim: make('g', '', svg)
	};
	const view = { yaw: 0, pitch: 0, targetYaw: 0, targetPitch: 0, frame: 0 };
	let size = { w: 0, h: 0 };
	let fit = { s: 16, ox: 0, oy: 0 };
	let center = { x: 0, y: 0 };
	/** @type {PlacedNode[]} */
	let placed = [];
	/** @type {SceneLink[]} */
	let sourceLinks = [];
	/** @type {Map<string, { g: SVGGElement, sides: SVGPolygonElement[], top: SVGPolygonElement, level: SVGPolygonElement | null, label: SVGTextElement }>} */
	let shapes = new Map();
	/** @type {{ item: ReturnType<typeof sceneLinks>[number], line: SVGPolylineElement }[]} */
	let lines = [];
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
		return [sx * fit.s + fit.ox, sy * fit.s + fit.oy];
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

	/** Le cadrage couvre toute la rotation : la scène pivote sans jamais sauter ni sortir. */
	function fitScene() {
		if (!placed.length || !size.w || !size.h) return;
		const xs = placed.flatMap((node) => [node.x, node.x + node.w]);
		const ys = placed.flatMap((node) => [node.y, node.y + node.d]);
		center = {
			x: (Math.min(...xs) + Math.max(...xs)) / 2,
			y: (Math.min(...ys) + Math.max(...ys)) / 2
		};
		const all = [];
		for (const yaw of [-YAW_MAX, 0, YAW_MAX]) {
			for (const pitch of [-PITCH_MAX / 2, PITCH_MAX / 2]) {
				for (const node of placed) {
					const z = node.h + node.base + 1.6;
					for (const [x, y] of [
						[node.x, node.y],
						[node.x + node.w, node.y],
						[node.x, node.y + node.d],
						[node.x + node.w, node.y + node.d]
					]) {
						all.push(project(x, y, 0, yaw, pitch), project(x, y, z, yaw, pitch));
					}
				}
			}
		}
		const px = all.map((p) => p[0]);
		const py = all.map((p) => p[1]);
		const [x0, x1, y0, y1] = [Math.min(...px), Math.max(...px), Math.min(...py), Math.max(...py)];
		const s = Math.min((size.w - 12) / (x1 - x0), (size.h - 8) / (y1 - y0));
		fit = { s, ox: size.w / 2 - ((x0 + x1) / 2) * s, oy: size.h / 2 - ((y0 + y1) / 2) * s };
	}

	function buildGrid() {
		groups.grid.replaceChildren();
		grid = [];
		if (!placed.length) return;
		const xs = placed.flatMap((node) => [node.x, node.x + node.w]);
		const ys = placed.flatMap((node) => [node.y, node.y + node.d]);
		const [x0, x1] = [Math.min(...xs) - 2, Math.max(...xs) + 2];
		const [y0, y1] = [Math.min(...ys) - 2, Math.max(...ys) + 2];
		for (let x = x0; x <= x1; x += 3) {
			grid.push({ line: make('polyline', 'grid-line', groups.grid), a: [x, y0, 0], b: [x, y1, 0] });
		}
		for (let y = y0; y <= y1; y += 3) {
			grid.push({ line: make('polyline', 'grid-line', groups.grid), a: [x0, y, 0], b: [x1, y, 0] });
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
			const sides = [0, 1, 2, 3].map(() => make('polygon', 'side', g));
			const top = make('polygon', 'top', g);
			const level = node.level === null ? null : make('polygon', 'level', g);
			const label = make('text', 'label', groups.labels);
			shapes.set(node.id, { g, sides, top, level, label });
		}
	}

	function buildLines() {
		groups.links.replaceChildren();
		lines = sceneLinks(placed, sourceLinks).map((item) => ({
			item,
			line: make('polyline', 'link', groups.links)
		}));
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
			shape.label.textContent = node.name.toUpperCase();
			shape.label.classList.toggle('down', node.state === 'down');
			shape.label.classList.toggle('sel', node.id === selected);
		}
		for (const { item, line } of lines) {
			line.style.setProperty('--c', item.to.color);
			line.classList.toggle('off', item.from.state === 'down' || item.to.state === 'down');
		}
	}

	/** Reçoit de nouvelles données. La scène n'est recréée que si les machines ont changé. */
	function update(/** @type {SceneNode[]} */ nodes, /** @type {SceneLink[]} */ links) {
		placed = layoutScene(nodes);
		sourceLinks = links;
		const next = `${placed.map((node) => node.id).join()}#${links.map((l) => `${l.from}>${l.to}`).join()}`;
		if (next !== signature) {
			signature = next;
			fitScene();
			buildGrid();
			buildShapes();
			buildLines();
		} else {
			// Les bouts des liens suivent les nœuds fraîchement placés.
			lines = sceneLinks(placed, sourceLinks).map((item, i) => ({ item, line: lines[i].line }));
		}
		paintStates();
		draw();
	}

	function draw() {
		if (!placed.length || !size.w) return;
		const { yaw } = view;
		for (const { line, a, b } of grid) line.setAttribute('points', points([a, b]));
		for (const { item, line } of lines) {
			line.setAttribute('points', points(item.path.map(([x, y]) => [x, y, 0])));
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
			.flatMap((node) => (node.plate ? [node, ...onPlate] : [node]));
		const nextOrder = sequence.map((node) => node.id).join();
		if (nextOrder !== order) {
			order = nextOrder;
			for (const node of sequence) {
				const shape = shapes.get(node.id);
				if (shape) groups.nodes.append(shape.g);
			}
		}

		const normals = [
			[0, -1],
			[1, 0],
			[0, 1],
			[-1, 0]
		];
		/** @type {Parameters<typeof placeLabels>[0]} */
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
			let shown = -1;
			shape.sides.forEach((side, i) => {
				const [ax, ay] = normals[i];
				const rx = ax * Math.cos(yaw) - ay * Math.sin(yaw);
				const ry = ax * Math.sin(yaw) + ay * Math.cos(yaw);
				const visible = rx + ry > 0;
				side.style.display = visible ? '' : 'none';
				if (!visible) return;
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
			// La jauge d'occupation est peinte sur une face visible.
			if (shape.level && node.level !== null && shown !== -1) {
				const [a, b] = [corners[shown], corners[(shown + 1) % 4]];
				/** @param {number} t */
				const along = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
				const fill = z0 + node.h * node.level;
				const [m1, m2] = [along(0.06), along(0.24)];
				shape.level.setAttribute(
					'points',
					points([
						[m1[0], m1[1], z0 + 0.1],
						[m2[0], m2[1], z0 + 0.1],
						[m2[0], m2[1], fill],
						[m1[0], m1[1], fill]
					])
				);
			}
			const [lx, ly] = node.plate
				? toPx(node.x + node.w / 2, node.y + node.d, z1)
				: toPx(node.x + node.w / 2, node.y + node.d / 2, z1 + 0.5);
			const priority = node.id === selected ? 4 : node.state === 'down' ? 3 : node.onPlate ? 1 : 2;
			labels.push({
				id: node.id,
				x: lx,
				y: node.plate ? ly + 14 : ly,
				width: node.name.length * LABEL_WIDTH_PER_CHAR + 6,
				priority
			});
		}
		const heights = placeLabels(labels);
		for (const label of labels) {
			const shape = shapes.get(label.id);
			if (!shape) continue;
			const y = heights.get(label.id);
			shape.label.style.display = y == null ? 'none' : '';
			if (y != null) {
				shape.label.setAttribute('x', label.x.toFixed(1));
				shape.label.setAttribute('y', y.toFixed(1));
			}
		}
		drawAim();
	}

	/** Le réticule du scanner suit sa cible, et un trait la relie à la fiche. */
	function drawAim() {
		groups.aim.replaceChildren();
		const node = placed.find((item) => item.id === selected);
		if (!node) return;
		// Le socle porte les invités : on le vise sur son nom, jamais en son milieu.
		const label = node.plate ? shapes.get(node.id)?.label : null;
		const [x, y] = label?.getAttribute('x')
			? [Number(label.getAttribute('x')), Number(label.getAttribute('y')) - LABEL_MIDDLE_PX]
			: toPx(node.x + node.w / 2, node.y + node.d / 2, node.base + node.h / 2);
		const r = Math.max(14, Math.min(34, Math.max(node.w, node.d, node.h) * fit.s * 0.6));
		const alert = node.state === 'down' ? ' alert' : '';
		const k = r + 8;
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

	/** Rotation amortie : elle ne tourne que le temps d'un mouvement. */
	function animate() {
		if (view.frame) return;
		if (isStill(svg)) {
			view.yaw = view.pitch = view.targetYaw = view.targetPitch = 0;
			return;
		}
		const step = () => {
			view.yaw += (view.targetYaw - view.yaw) * DAMPING;
			view.pitch += (view.targetPitch - view.pitch) * DAMPING;
			draw();
			const moving =
				Math.abs(view.targetYaw - view.yaw) > 0.001 ||
				Math.abs(view.targetPitch - view.pitch) > 0.001;
			view.frame = moving ? requestAnimationFrame(step) : 0;
		};
		view.frame = requestAnimationFrame(step);
	}

	/** @param {EventTarget | null} target */
	const nodeUnder = (target) =>
		/** @type {SVGGElement | null | undefined} */ (
			/** @type {Element | null} */ (target)?.closest?.('.node')
		)?.dataset.id;

	/** @param {PointerEvent} event */
	function onmove(event) {
		if (event.pointerType === 'mouse') {
			const box = stage.getBoundingClientRect();
			view.targetYaw = ((event.clientX - box.left) / box.width - 0.5) * 2 * YAW_MAX;
			view.targetPitch = ((event.clientY - box.top) / box.height - 0.5) * -PITCH_MAX;
			animate();
		}
		onhover(nodeUnder(event.target) ?? null);
	}
	function onleave() {
		onhover(null);
		view.targetYaw = 0;
		view.targetPitch = 0;
		animate();
	}
	/** @param {MouseEvent} event */
	function onclick(event) {
		onpick(nodeUnder(event.target) ?? null);
	}
	stage.addEventListener('pointermove', onmove);
	stage.addEventListener('pointerleave', onleave);
	stage.addEventListener('click', onclick);

	const observer = new ResizeObserver(() => {
		size = { w: stage.clientWidth, h: stage.clientHeight };
		fitScene();
		draw();
	});
	observer.observe(stage);

	return {
		update,
		/** @param {string} id */
		select(id) {
			selected = id;
			paintStates();
			draw();
		},
		destroy() {
			if (view.frame) cancelAnimationFrame(view.frame);
			observer.disconnect();
			stage.removeEventListener('pointermove', onmove);
			stage.removeEventListener('pointerleave', onleave);
			stage.removeEventListener('click', onclick);
		}
	};
}
