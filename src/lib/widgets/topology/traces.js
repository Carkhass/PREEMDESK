/**
 * Les liens de la topologie en pistes de circuit imprimé : au sol, à angle droit, autour des blocs, coins
 * coupés à 45°. Chaque piste cherche son chemin sur une grille (A*) : un coude coûte, longer une piste
 * étrangère coûte beaucoup, la croiser un peu, la côtoyer un peu aussi, pour que les voisines gardent leur
 * couloir. Deux pistes qui partent du même bloc, elles, se rejoignent en un tronc : c'est un bus. Les
 * pistes courtes passent d'abord : elles restent droites, les longues font le tour. Un socle (le plateau de
 * l'hôte) se traverse : la piste y monte par un via et court entre les blocs posés dessus.
 *
 * @typedef {{ id: string, x: number, y: number, w: number, d: number }} Footprint
 */

/** Le pas de la grille, en unités de la scène : deux pistes voisines restent séparées d'un pas. */
export const TRACE_STEP = 0.5;
/** Le dégagement autour d'un bloc : une piste ne le frôle pas. */
const CLEARANCE = 0.5;
const MARGIN = 3;
const TURN = 2;
const OVERLAP = 30;
const CROSS = 4;
const BESIDE = 1.2;
/** Suivre le tronc d'une piste du même bloc coûte moins qu'un pas libre : les pistes s'y rassemblent. */
const TRUNK = 0.6;
/** La longueur coupée à chaque coude, pour l'angle à 45°. */
const CHAMFER = 0.35;

/**
 * Un tas binaire minimal, pour l'ordre de visite de l'A*.
 * @template T
 */
class Heap {
	/** @type {{ key: number, value: T }[]} */
	items = [];
	/** @param {number} key @param {T} value */
	push(key, value) {
		const items = this.items;
		items.push({ key, value });
		for (let i = items.length - 1; i > 0;) {
			const parent = (i - 1) >> 1;
			if (items[parent].key <= items[i].key) break;
			[items[parent], items[i]] = [items[i], items[parent]];
			i = parent;
		}
	}
	pop() {
		const items = this.items;
		const top = items[0];
		const last = /** @type {{ key: number, value: T }} */ (items.pop());
		if (items.length) {
			items[0] = last;
			for (let i = 0; ;) {
				const [l, r] = [2 * i + 1, 2 * i + 2];
				let m = i;
				if (l < items.length && items[l].key < items[m].key) m = l;
				if (r < items.length && items[r].key < items[m].key) m = r;
				if (m === i) break;
				[items[m], items[i]] = [items[i], items[m]];
				i = m;
			}
		}
		return top?.value;
	}
	get size() {
		return this.items.length;
	}
}

/**
 * Les coudes d'un tracé coupés à 45°.
 * @param {[number, number][]} points
 * @returns {[number, number][]}
 */
export function chamfer(points) {
	/** @type {[number, number][]} */
	const out = [points[0]];
	for (let i = 1; i < points.length - 1; i++) {
		const [a, b, c] = [points[i - 1], points[i], points[i + 1]];
		const into = Math.hypot(b[0] - a[0], b[1] - a[1]);
		const away = Math.hypot(c[0] - b[0], c[1] - b[1]);
		const turn = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
		if (!turn || !into || !away) {
			out.push(b);
			continue;
		}
		const k = Math.min(CHAMFER, into / 2, away / 2);
		out.push([b[0] - ((b[0] - a[0]) / into) * k, b[1] - ((b[1] - a[1]) / into) * k]);
		out.push([b[0] + ((c[0] - b[0]) / away) * k, b[1] + ((c[1] - b[1]) / away) * k]);
	}
	out.push(points[points.length - 1]);
	return out;
}

/**
 * Trace chaque paire en piste, dans l'ordre des plus courtes d'abord.
 * @template {Footprint} N
 * @param {Footprint[]} obstacles Les blocs que les pistes contournent.
 * @param {[N, N][]} pairs
 * @param {Footprint[]} [floors] Les socles qu'elles traversent.
 * @returns {{ from: N, to: N, path: [number, number][] }[]} Dans l'ordre des paires reçues. Une paire
 *   sans chemin garde un tracé en L, d'un centre à l'autre.
 */
export function routeTraces(obstacles, pairs, floors = []) {
	const all = [...obstacles, ...floors];
	if (!all.length) return [];
	const x0 = Math.min(...all.map((n) => n.x)) - MARGIN;
	const y0 = Math.min(...all.map((n) => n.y)) - MARGIN;
	const x1 = Math.max(...all.map((n) => n.x + n.w)) + MARGIN;
	const y1 = Math.max(...all.map((n) => n.y + n.d)) + MARGIN;
	const cols = Math.ceil((x1 - x0) / TRACE_STEP) + 1;
	const rows = Math.ceil((y1 - y0) / TRACE_STEP) + 1;
	const at = (/** @type {number} */ i, /** @type {number} */ j) => [
		x0 + i * TRACE_STEP,
		y0 + j * TRACE_STEP
	];
	/** @param {Footprint} n @param {number} pad @param {number} x @param {number} y */
	const inside = (n, pad, x, y) =>
		x > n.x - pad && x < n.x + n.w + pad && y > n.y - pad && y < n.y + n.d + pad;

	const blocked = new Uint8Array(cols * rows);
	for (let j = 0; j < rows; j++) {
		for (let i = 0; i < cols; i++) {
			const [x, y] = at(i, j);
			if (obstacles.some((n) => inside(n, CLEARANCE, x, y))) blocked[j * cols + i] = 1;
		}
	}
	/** Ce que les pistes déjà posées occupent : 1 à l'horizontale, 2 à la verticale. */
	const used = new Uint8Array(cols * rows);
	/** Les blocs que relient les pistes passées par chaque case. @type {(Set<string> | null)[]} */
	const owners = new Array(cols * rows).fill(null);
	/** @param {number} cell @param {Set<string>} net */
	const shares = (cell, net) => {
		const here = owners[cell];
		return !!here && [...net].some((id) => here.has(id));
	};

	/**
	 * Les cases libres au ras d'un bloc, sur ses côtés (pas ses coins), et le point de son bord en face.
	 * @param {Footprint} n
	 * @returns {Map<number, [number, number]>}
	 */
	function ports(n) {
		/** @type {Map<number, [number, number]>} */
		const found = new Map();
		const reach = CLEARANCE + TRACE_STEP;
		for (let j = 0; j < rows; j++) {
			for (let i = 0; i < cols; i++) {
				const cell = j * cols + i;
				if (blocked[cell]) continue;
				const [x, y] = at(i, j);
				if (!inside(n, reach + 1e-6, x, y)) continue;
				const alongX = x > n.x && x < n.x + n.w;
				const alongY = y > n.y && y < n.y + n.d;
				if (alongX === alongY) continue;
				found.set(cell, [
					alongX ? x : x < n.x ? n.x : n.x + n.w,
					alongY ? y : y < n.y ? n.y : n.y + n.d
				]);
			}
		}
		return found;
	}

	const STEPS = [
		[1, 0],
		[0, 1],
		[-1, 0],
		[0, -1]
	];

	/**
	 * @param {Map<number, [number, number]>} starts
	 * @param {Map<number, [number, number]>} goals
	 * @param {Footprint} target
	 * @param {Set<string>} net Les deux blocs de la piste : un tronc qui en part se partage.
	 * @returns {number[] | null} Les cases, du départ à l'arrivée.
	 */
	function search(starts, goals, target, net) {
		const [tx0, ty0] = [target.x - CLEARANCE, target.y - CLEARANCE];
		const [tx1, ty1] = [target.x + target.w + CLEARANCE, target.y + target.d + CLEARANCE];
		/** @param {number} cell */
		const guess = (cell) => {
			const [x, y] = at(cell % cols, Math.floor(cell / cols));
			const dx = x < tx0 ? tx0 - x : x > tx1 ? x - tx1 : 0;
			const dy = y < ty0 ? ty0 - y : y > ty1 ? y - ty1 : 0;
			// Au prix d'un pas de tronc, le moins cher : jamais plus que le chemin restant.
			return ((dx + dy) / TRACE_STEP) * TRUNK;
		};
		// Un état : une case et la direction d'arrivée (4 : le départ).
		const best = new Float64Array(cols * rows * 5).fill(Infinity);
		const from = new Int32Array(cols * rows * 5).fill(-1);
		/** @type {Heap<number>} */
		const heap = new Heap();
		for (const cell of starts.keys()) {
			const state = cell * 5 + 4;
			best[state] = used[cell] && !shares(cell, net) ? OVERLAP : 0;
			heap.push(best[state] + guess(cell), state);
		}
		while (heap.size) {
			const state = /** @type {number} */ (heap.pop());
			const cell = Math.floor(state / 5);
			const dir = state % 5;
			if (goals.has(cell)) {
				const cells = [];
				for (let s = state; s !== -1; s = from[s]) cells.push(Math.floor(s / 5));
				return cells.reverse();
			}
			const [i, j] = [cell % cols, Math.floor(cell / cols)];
			STEPS.forEach(([di, dj], next) => {
				const [ni, nj] = [i + di, j + dj];
				if (ni < 0 || nj < 0 || ni >= cols || nj >= rows) return;
				const target = nj * cols + ni;
				if (blocked[target]) return;
				const axis = di ? 1 : 2;
				const trunk = used[target] & axis && shares(target, net);
				let cost = trunk ? TRUNK : 1;
				if (dir !== 4 && dir !== next) cost += TURN;
				if (!trunk && used[target] & axis) cost += OVERLAP;
				else if (!trunk && used[target]) cost += CROSS;
				// Une piste étrangère voisine dans le même sens : on garde un pas d'écart.
				const [si, sj] = di ? [0, 1] : [1, 0];
				for (const side of [-1, 1]) {
					const [ai, aj] = [ni + si * side, nj + sj * side];
					if (ai < 0 || aj < 0 || ai >= cols || aj >= rows) continue;
					const beside = aj * cols + ai;
					if (used[beside] & axis && !shares(beside, net)) cost += BESIDE;
				}
				const nextState = target * 5 + next;
				const total = best[state] + cost;
				if (total >= best[nextState]) return;
				best[nextState] = total;
				from[nextState] = state;
				heap.push(total + guess(target), nextState);
			});
		}
		return null;
	}

	/** @param {Footprint} n */
	const middle = (n) => [n.x + n.w / 2, n.y + n.d / 2];
	const order = pairs
		.map((pair, index) => {
			const [a, b] = pair.map(middle);
			return { pair, index, length: Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) };
		})
		.sort((p, q) => p.length - q.length || p.index - q.index);

	/** @type {{ from: N, to: N, path: [number, number][] }[]} */
	const result = [];
	for (const { pair, index } of order) {
		const [a, b] = pair;
		const starts = ports(a);
		const goals = ports(b);
		const net = new Set([a.id, b.id]);
		const cells = starts.size && goals.size ? search(starts, goals, b, net) : null;
		if (!cells) {
			const [[ax, ay], [bx, by]] = [middle(a), middle(b)];
			result[index] = {
				from: a,
				to: b,
				path: [
					[ax, ay],
					[bx, ay],
					[bx, by]
				]
			};
			continue;
		}
		for (let k = 1; k < cells.length; k++) {
			const axis = cells[k] - cells[k - 1] === 1 || cells[k - 1] - cells[k] === 1 ? 1 : 2;
			used[cells[k]] |= axis;
			used[cells[k - 1]] |= axis;
		}
		for (const cell of cells) {
			const here = owners[cell] ?? (owners[cell] = new Set());
			here.add(a.id).add(b.id);
		}
		// Les coudes seuls, puis le bord de chaque bloc au bout.
		/** @type {[number, number][]} */
		const corners = [];
		cells.forEach((cell, k) => {
			const prev = cells[k - 1];
			const next = cells[k + 1];
			if (prev !== undefined && next !== undefined && cell - prev === next - cell) return;
			corners.push(/** @type {[number, number]} */ (at(cell % cols, Math.floor(cell / cols))));
		});
		const path = /** @type {[number, number][]} */ ([
			/** @type {[number, number]} */ (starts.get(cells[0])),
			...corners,
			/** @type {[number, number]} */ (goals.get(cells[cells.length - 1]))
		]);
		result[index] = { from: a, to: b, path: chamfer(path) };
	}
	return result;
}

/**
 * Découpe une piste au bord des socles : ce qui court au sol, et ce qui court sur un socle. Chaque bout
 * porte son niveau ; deux bouts voisins partagent le point du bord, où passe le via.
 * @param {[number, number][]} path
 * @param {Footprint | Footprint[] | undefined} floors Un socle par hôte.
 * @returns {{ up: boolean, floor: number, points: [number, number][] }[]} `floor` : l'index du socle, -1 au sol.
 */
export function splitOnFloor(path, floors) {
	const list = [floors ?? []].flat();
	if (!list.length || path.length < 2) return [{ up: false, floor: -1, points: path }];
	/** @param {number} x @param {number} y */
	const on = (x, y) =>
		list.findIndex(
			(floor) => x > floor.x && x < floor.x + floor.w && y > floor.y && y < floor.y + floor.d
		);
	/** @type {{ up: boolean, floor: number, points: [number, number][] }[]} */
	const runs = [];
	/** @param {[number, number]} point @param {number} floor */
	const add = (point, floor) => {
		const last = runs[runs.length - 1];
		if (last && last.floor === floor) last.points.push(point);
		else
			runs.push({
				up: floor >= 0,
				floor,
				points: last ? [last.points[last.points.length - 1], point] : [point]
			});
	};
	for (let k = 1; k < path.length; k++) {
		const [p, q] = [path[k - 1], path[k]];
		// Les passages du bord sur ce segment, dans l'ordre.
		const ts = [];
		for (const [edge, axis] of list.flatMap((floor) => [
			[floor.x, 0],
			[floor.x + floor.w, 0],
			[floor.y, 1],
			[floor.y + floor.d, 1]
		])) {
			const span = q[axis] - p[axis];
			if (!span) continue;
			const t = (edge - p[axis]) / span;
			if (t > 0 && t < 1) ts.push(t);
		}
		const cuts = [0, ...ts.sort((a, b) => a - b), 1];
		for (let c = 1; c < cuts.length; c++) {
			const [t0, t1] = [cuts[c - 1], cuts[c]];
			const mid = (t0 + t1) / 2;
			const floor = on(p[0] + (q[0] - p[0]) * mid, p[1] + (q[1] - p[1]) * mid);
			if (!runs.length) runs.push({ up: floor >= 0, floor, points: [p] });
			add([p[0] + (q[0] - p[0]) * t1, p[1] + (q[1] - p[1]) * t1], floor);
		}
	}
	return runs;
}
