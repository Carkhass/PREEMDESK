import { ACC, CORE_KINDS, EDGE_ORDER, PILL_H, RED, pillWidth } from './blueprint.js';

/**
 * Les pistes d'une machine isolée dans le Plan 2D : un couloir par lien. Chaque piste cherche son chemin entre les
 * blocs en sachant où passent les autres : elle peut les croiser à angle droit, jamais les longer de trop près.
 */

/** @typedef {import('./blueprint.js').Plan} Plan */
/** @typedef {import('./blueprint.js').Box} Box */
/** @typedef {{ box: Box & { id: string }, labels: string[], down: boolean, color: string }} End */

const TURN = 60;
const CROSS = 110;
/** Au-delà, chaque piste n'est tracée qu'une fois : la reprise coûterait plus qu'elle ne démêle. */
const REROUTE_MAX = 12;

/** @param {Box} a @param {Box} b @param {number} [gap] */
const hit = (a, b, gap = 3) =>
	a.x < b.x + b.w + gap && a.x + a.w > b.x - gap && a.y < b.y + b.h + gap && a.y + a.h > b.y - gap;

/** @param {number[][]} pts @returns {Box[]} */
const segments = (pts) =>
	pts.slice(1).map((b, i) => {
		const a = pts[i];
		return {
			x: Math.min(a[0], b[0]),
			y: Math.min(a[1], b[1]),
			w: Math.abs(a[0] - b[0]),
			h: Math.abs(a[1] - b[1])
		};
	});

/** Ce qu'une piste ne traverse pas : les blocs écrits, sauf le passage laissé dans l'en-tête d'un hôte. @param {Plan} plan */
export function wallsOf(plan) {
	return [
		...plan.tiles.flatMap((o) => {
			if (o.cell) return [];
			const { id, x, y, w, h, gate } = o;
			return gate
				? [
						{ id, x, y, w: gate[0], h },
						{ id, x: x + gate[1], y, w: w - gate[1], h }
					]
				: [{ id, x, y, w, h }];
		}),
		...plan.panels.map(({ id, x, y, w, h }) => ({ id, x, y, w, h })),
		...plan.blocks.filter((b) => b.text)
	];
}

/** Les bouts de lien d'une machine, un par bloc à l'autre extrémité. @param {Plan} plan @param {string} id */
function endsOf({ model, tiles, panels, blocks }, id) {
	const boxes = [...blocks, ...tiles.filter((o) => !o.cell), ...panels];
	/** Là où une machine se voit : son bloc, celui de son hôte sans le détail, ou le panneau du stockage. @param {string} at */
	const boxOf = (at) => {
		const kind = model.byId.get(at)?.kind;
		return (
			boxes.find((o) => o.id === (model.homes.get(at) ?? at)) ??
			boxes.find((o) => o.id === (kind === 'nas' ? 'storage' : kind === 'device' ? 'lan' : null)) ??
			boxes.find((o) => o.id === 'net' && [...EDGE_ORDER, ...CORE_KINDS].includes(kind)) ??
			boxes.find((o) =>
				model.bays.some(
					(bay) =>
						bay.host.id === o.id && bay.guests.some((g) => g.id === (model.homes.get(at) ?? at))
				)
			)
		);
	};
	const source = boxOf(id);
	/** @type {Map<string, End>} */
	const ends = new Map();
	for (const l of source ? model.links : []) {
		if (l.from !== id && l.to !== id) continue;
		const other = l.from === id ? l.to : l.from;
		const box = boxOf(other);
		if (!box || box === source) continue;
		const end = ends.get(box.id) ?? {
			box,
			labels: /** @type {string[]} */ ([]),
			down: false,
			color: model.byId.get(other)?.color ?? ACC
		};
		const piece = l.text ? `${l.from === id ? '→' : '←'} ${l.text}` : '';
		if (piece && !end.labels.includes(piece)) end.labels.push(piece);
		end.down ||= Boolean(l.down);
		ends.set(box.id, end);
	}
	return { source, targets: [...ends.values()] };
}

/** Garde les premières valeurs, dans l'ordre d'importance, et écarte celles qui les touchent presque. @param {number[]} list @param {number} min @param {number} max */
function axis(list, min, max) {
	/** @type {number[]} */
	const kept = [];
	for (const v of list)
		if (v >= min && v <= max && !kept.some((k) => Math.abs(k - v) < 4)) kept.push(v);
	return kept.sort((a, b) => a - b);
}

/** Les lignes où une piste peut passer, sur un axe. @param {number[]} edges @param {number[]} first @param {number} lane @param {number} min @param {number} max */
function rails(edges, first, lane, min, max) {
	const sorted = [...new Set(edges)].sort((a, b) => a - b);
	const middles = sorted.slice(1).flatMap((v, i) => {
		const gap = v - sorted[i];
		return gap >= lane && gap < lane * 9 ? [(v + sorted[i]) / 2] : [];
	});
	const beside = [0, 1, 2, 3].flatMap((k) =>
		sorted.flatMap((v) => [v - lane * (k + 0.75), v + lane * (k + 0.75)])
	);
	return axis([...first, ...middles, ...beside], min, max);
}

/** Le tas des chemins à prolonger, le moins cher d'abord. */
function heapOf() {
	/** @type {[number, number][]} */
	const heap = [];
	return {
		size: () => heap.length,
		/** @param {number} c @param {number} n */
		push(c, n) {
			let i = heap.push([c, n]) - 1;
			while (i) {
				const p = (i - 1) >> 1;
				if (heap[p][0] <= heap[i][0]) break;
				[heap[p], heap[i]] = [heap[i], heap[p]];
				i = p;
			}
		},
		pop() {
			const first = heap[0];
			const last = /** @type {[number, number]} */ (heap.pop());
			if (heap.length) {
				heap[0] = last;
				for (let i = 0; ;) {
					let k = 2 * i + 1;
					if (k >= heap.length) break;
					if (k + 1 < heap.length && heap[k + 1][0] < heap[k][0]) k += 1;
					if (heap[i][0] <= heap[k][0]) break;
					[heap[i], heap[k]] = [heap[k], heap[i]];
					i = k;
				}
			}
			return first;
		}
	};
}

/** Les pistes déjà tracées d'un plan : repasser sur une machine ne recalcule rien. @type {WeakMap<Plan, Map<string, ReturnType<typeof traceAll>>>} */
const traced = new WeakMap();
/**
 * Les vrais liens d'une machine et leurs débits, chacun dans son couloir : jamais à travers un texte.
 * @param {Plan} plan @param {string} id
 */
export function focusLinks(plan, id) {
	const known = traced.get(plan) ?? new Map();
	traced.set(plan, known);
	if (!known.has(id)) known.set(id, traceAll(plan, id));
	return /** @type {ReturnType<typeof traceAll>} */ (known.get(id));
}

/** @param {Plan} plan @param {string} id */
function traceAll(plan, id) {
	const { source, targets } = endsOf(plan, id);
	if (!source || !targets.length) return [];
	const { lane } = plan;
	const ported = [source, ...targets.map((e) => e.box)];
	/** Un hôte qui n'est pas concerné se contourne ; on n'entre que chez ceux qui portent un bout de lien. @param {Box} b */
	const open = (b) => ported.some((o) => hit(o, b, -1));
	const walls = [...wallsOf(plan), ...plan.blocks.filter((b) => !open(b))];
	const frames = plan.blocks.filter(open);

	/** @param {number} from @param {number} size @param {number} count */
	const spread = (from, size, count) => {
		const step = Math.max(lane, Math.min(lane * 2.5, (size - lane * 2) / Math.max(1, count - 1)));
		return Array.from({ length: count }, (_, i) => from + size / 2 + (i - (count - 1) / 2) * step);
	};
	const sides = targets.length + (targets.length % 2 ? 0 : 1);
	const all = [...walls, ...frames];
	const xs = rails(
		all.flatMap((o) => [o.x, o.x + o.w]),
		[...targets.map(({ box }) => box.x + box.w / 2), ...spread(source.x, source.w, sides)],
		lane,
		lane * 0.5,
		plan.width - lane * 0.5
	);
	const ys = rails(
		all.flatMap((o) => [o.y, o.y + o.h]),
		[...targets.map(({ box }) => box.y + box.h / 2), ...spread(source.y, source.h, 3)],
		lane,
		plan.top,
		plan.bottom
	);
	const nx = xs.length;
	const ny = ys.length;
	const nodes = nx * ny;

	/** Les pas coupés par un bloc : du croisement à son voisin de droite, à celui du dessous. */
	const wallH = new Uint8Array(nodes);
	const wallV = new Uint8Array(nodes);
	/** Les pas trop près d'un bord : permis, mais le milieu du couloir vaut mieux. */
	const nearH = new Uint8Array(nodes);
	const nearV = new Uint8Array(nodes);
	/** @param {Box} o @param {number} c @param {Uint8Array} stepsH @param {Uint8Array} stepsV */
	const fence = (o, c, stepsH, stepsV) => {
		const [x0, x1, y0, y1] = [o.x - c, o.x + o.w + c, o.y - c, o.y + o.h + c];
		for (let j = 0; j < ny; j += 1) {
			if (ys[j] >= y1 || (j + 1 < ny ? ys[j + 1] : ys[j]) <= y0) continue;
			const inY = ys[j] > y0;
			for (let i = 0; i < nx; i += 1) {
				if (xs[i] >= x1) break;
				if (inY && i + 1 < nx && xs[i + 1] > x0) stepsH[j * nx + i] = 1;
				if (xs[i] > x0 && j + 1 < ny) stepsV[j * nx + i] = 1;
			}
		}
	};
	for (const o of walls) {
		fence(o, lane * 0.4, wallH, wallV);
		fence(o, lane, nearH, nearV);
	}
	/** @param {number} x @param {number} y */
	const free = (x, y) =>
		!walls.some(
			(o) =>
				x > o.x - lane * 0.4 &&
				x < o.x + o.w + lane * 0.4 &&
				y > o.y - lane * 0.4 &&
				y < o.y + o.h + lane * 0.4
		);

	/** Les accès d'un bloc : toute ligne qui arrive droit sur un de ses côtés, au plus près de lui. @param {Box} o */
	const portsOf = (o) => {
		const inset = lane * 0.9;
		/** @type {{ at: number, vertical: number, off: number, edge: number[] }[]} */
		const ports = [];
		const above = ys.findLastIndex((y) => y < o.y - lane * 0.4);
		const below = ys.findIndex((y) => y > o.y + o.h + lane * 0.4);
		const left = xs.findLastIndex((x) => x < o.x - lane * 0.4);
		const right = xs.findIndex((x) => x > o.x + o.w + lane * 0.4);
		/** @param {number} i @param {number} j @param {number} vertical @param {number} off @param {number[]} edge */
		const add = (i, j, vertical, off, edge) => {
			if (i >= 0 && j >= 0 && free(xs[i], ys[j]))
				ports.push({ at: j * nx + i, vertical, off, edge });
		};
		xs.forEach((x, i) => {
			if (x < o.x + inset || x > o.x + o.w - inset) return;
			const off = Math.abs(x - o.x - o.w / 2) * 0.12;
			add(i, above, 1, off, [x, o.y]);
			add(i, below, 1, off, [x, o.y + o.h]);
		});
		ys.forEach((y, j) => {
			if (y < o.y + inset || y > o.y + o.h - inset) return;
			const off = Math.abs(y - o.y - o.h / 2) * 0.12;
			add(left, j, 0, off, [o.x, y]);
			add(right, j, 0, off, [o.x + o.w, y]);
		});
		return ports;
	};
	const starts = portsOf(source);
	const goals = targets.map(({ box }) => portsOf(box));

	/** Là où une piste ne peut plus aller à l'horizontale, à la verticale ; là où elle en croiserait une autre. */
	const banH = new Uint8Array(nodes);
	const banV = new Uint8Array(nodes);
	const useH = new Uint8Array(nodes);
	const useV = new Uint8Array(nodes);
	/** Les pas pris par les pastilles des autres pistes. */
	const pillH = new Uint8Array(nodes);
	const pillV = new Uint8Array(nodes);
	/** @param {Box} s @param {number} apart @param {boolean} used */
	const occupy = (s, apart, used) => {
		const flat = s.w >= s.h;
		const near = apart - 0.01;
		for (let j = 0; j < ny; j += 1) {
			const y = ys[j];
			if (y <= s.y - near || y >= s.y + s.h + near) continue;
			for (let i = 0; i < nx; i += 1) {
				const x = xs[i];
				if (x <= s.x - near || x >= s.x + s.w + near) continue;
				const n = j * nx + i;
				(flat ? banH : banV)[n] = 1;
				if (used && x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h)
					(flat ? useH : useV)[n] = 1;
			}
		}
	};
	/** @type {(number[][] | null)[]} */
	const paths = targets.map(() => null);
	/** @type {({ label: string, box: Box } | null)[]} */
	const pills = targets.map(() => null);
	/** @param {number} except @param {number} [apart] */
	const settle = (except, apart = lane) => {
		for (const a of [banH, banV, useH, useV, pillH, pillV]) a.fill(0);
		for (const { x, y, w, h } of frames)
			for (const side of [
				{ x, y, w, h: 0 },
				{ x, y: y + h, w, h: 0 },
				{ x, y, w: 0, h },
				{ x: x + w, y, w: 0, h }
			])
				occupy(side, lane * 0.6, false);
		paths.forEach((pts, i) => {
			if (pts && i !== except) for (const s of segments(pts)) occupy(s, apart, true);
		});
		pills.forEach((pill, i) => {
			if (pill && i !== except) fence(pill.box, 5, pillH, pillV);
		});
	};

	const cost = new Float64Array(nodes * 2);
	const back = new Int32Array(nodes * 2);
	/** @typedef {typeof goals[number][number]} Port */
	/**
	 * @param {number} k @param {boolean} [loose] Faute de couloir libre, longer une autre piste plutôt que rien.
	 * @param {(p: Port, end: string) => boolean} [allow]
	 */
	const route = (k, loose = false, allow = () => true) => {
		const { box } = targets[k];
		cost.fill(Infinity);
		back.fill(-1);
		const heap = heapOf();
		/** Ce qui reste au moins à parcourir. @param {number} at */
		const ahead = (at) => {
			const x = xs[at % nx];
			const y = ys[Math.floor(at / nx)];
			return Math.max(0, box.x - x, x - box.x - box.w) + Math.max(0, box.y - y, y - box.y - box.h);
		};
		/** @param {number} at @param {number} vertical */
		const banned = (at, vertical) => !loose && (vertical ? banV : banH)[at];
		for (const p of starts) {
			if (banned(p.at, p.vertical) || !allow(p, 'start')) continue;
			const n = p.at * 2 + p.vertical;
			if (p.off < cost[n]) {
				cost[n] = p.off;
				heap.push(p.off + ahead(p.at), n);
			}
		}
		/** @type {Map<number, typeof goals[number][number]>} */
		const ends = new Map();
		for (const p of goals[k])
			if (!banned(p.at, p.vertical) && allow(p, 'goal')) ends.set(p.at * 2 + p.vertical, p);
		let best = Infinity;
		let last = -1;
		while (heap.size()) {
			const [total, n] = heap.pop();
			if (total >= best) break;
			const at = n >> 1;
			const vertical = n & 1;
			const c = cost[n];
			if (total > c + ahead(at) + 0.001) continue;
			const goal = ends.get(n);
			if (goal && c + goal.off < best) {
				best = c + goal.off;
				last = n;
			}
			const i = at % nx;
			const j = (at - i) / nx;
			// Tourner sur place : interdit là où passe déjà une piste, qui y perdrait la sienne.
			const other = at * 2 + (vertical ? 0 : 1);
			if (!banned(at, vertical ? 0 : 1) && c + TURN < cost[other]) {
				cost[other] = c + TURN;
				back[other] = n;
				heap.push(c + TURN + ahead(at), other);
			}
			for (const d of [-1, 1]) {
				const a = vertical ? i : i + d;
				const b = vertical ? j + d : j;
				if (a < 0 || b < 0 || a >= nx || b >= ny) continue;
				const to = b * nx + a;
				const gone = Math.min(at, to);
				if ((vertical ? wallV : wallH)[gone] || banned(to, vertical)) continue;
				if (!loose && (vertical ? pillV : pillH)[gone]) continue;
				const step = vertical ? Math.abs(ys[b] - ys[j]) : Math.abs(xs[a] - xs[i]);
				const hug = loose && (vertical ? banV : banH)[to] ? 8 : 1;
				const near = (vertical ? nearV : nearH)[gone] ? 1.4 : 1;
				const next = c + step * hug * near + ((vertical ? useH : useV)[to] ? CROSS : 0);
				const m = to * 2 + vertical;
				if (next < cost[m]) {
					cost[m] = next;
					back[m] = n;
					heap.push(next + ahead(to), m);
				}
			}
		}
		if (last < 0) return null;
		/** @type {number[][]} */
		const pts = [];
		let first = last;
		for (let n = last; n >= 0; n = back[n]) {
			first = n;
			pts.push([xs[(n >> 1) % nx], ys[Math.floor((n >> 1) / nx)]]);
		}
		const start = starts.find((p) => p.at * 2 + p.vertical === first);
		const from = /** @type {typeof goals[number][number]} */ (ends.get(last)).edge;
		// Un virage donne deux fois son point : un seul suffit.
		const once = [from, ...pts, start?.edge ?? pts[pts.length - 1]].filter(
			(p, i, list) => !i || p[0] !== list[i - 1][0] || p[1] !== list[i - 1][1]
		);
		return once.filter(
			(p, i, list) =>
				i === 0 ||
				i === list.length - 1 ||
				!(
					(list[i - 1][0] === p[0] && list[i + 1][0] === p[0]) ||
					(list[i - 1][1] === p[1] && list[i + 1][1] === p[1])
				)
		);
	};

	const lit = plan.model.related.get(id) ?? new Set([id]);
	/** La pastille d'une piste : sur elle, à l'écart de tout le reste. @param {number} k @param {Box[]} solid */
	const pillOf = (k, solid) => {
		const pts = paths[k];
		if (!pts) return null;
		const { labels } = targets[k];
		const taken = [
			...solid,
			...paths.flatMap((p, i) => (p && i !== k ? segments(p) : [])),
			...pills.flatMap((p, i) => (p && i !== k ? [p.box] : []))
		];
		// Deux débits, sinon le premier seul : un lien muet dirait moins.
		for (const label of new Set([labels.slice(0, 2).join(' · '), labels[0] ?? ''])) {
			if (!label) continue;
			const w = pillWidth(label);
			/** @type {{ box: Box, cost: number }[]} */
			const spots = segments(pts).flatMap((s) => {
				// Un nombre pair : le milieu du trait en fait partie.
				const steps = 2 * Math.max(1, Math.round((s.w + s.h) / 16));
				return Array.from({ length: steps - 1 }, (_, i) => {
					const x = s.x + (s.w * (i + 1)) / steps;
					const y = s.y + (s.h * (i + 1)) / steps;
					const box = { x: x - w / 2, y: y - PILL_H / 2, w, h: PILL_H };
					// Le trait doit dépasser des deux côtés ; plus la pastille est loin de tout, mieux elle se lit.
					const [run, half] = s.w > s.h ? [s.w, w / 2 + 6] : [s.h, PILL_H / 2 + 6];
					const at = (run * (i + 1)) / steps;
					const whole = at >= half && at <= run - half;
					const tight = [12, 6, 0].findIndex((gap) => !taken.some((o) => hit(box, o, gap + 3)));
					return { box, cost: (tight < 0 ? Infinity : tight) + (whole ? 0 : 2) };
				});
			});
			const best = spots
				.filter(
					({ box }) =>
						box.x > 4 && box.x + w < plan.width - 4 && !plan.signs.some((o) => hit(box, o))
				)
				.reduce((a, b) => (b.cost < a.cost ? b : a), {
					box: { x: 0, y: 0, w, h: 0 },
					cost: Infinity
				});
			if (best.cost < Infinity) return { label, box: best.box };
		}
		return null;
	};

	const far = (/** @type {Box} */ o) =>
		Math.abs(o.x + o.w / 2 - source.x - source.w / 2) +
		Math.abs(o.y + o.h / 2 - source.y - source.h / 2);
	let order = targets.map((_, i) => i).sort((a, b) => far(targets[a].box) - far(targets[b].box));
	/** Trace tout dans l'ordre ; rend la première piste restée sans couloir à elle. */
	const trace = () => {
		/** @type {number | undefined} */
		let stuck;
		// Les premières tracées ignoraient les suivantes : une seconde passe les déplace si cela évite un croisement.
		for (let pass = 0; pass < (targets.length > REROUTE_MAX ? 1 : 2); pass += 1)
			for (const k of order) {
				settle(k);
				paths[k] = route(k) ?? paths[k];
				if (!paths[k]) {
					// Plus près des autres s'il le faut, par-dessus en dernier recours.
					stuck ??= k;
					settle(k, lane / 2);
					paths[k] = route(k) ?? route(k, true);
				}
				pills[k] = pillOf(k, walls);
				const first = paths[k];
				if (pills[k] || !first || !targets[k].labels.length) continue;
				// Pas de place pour son débit : un autre accès, plus loin sur le bloc, donne un trait plus long.
				const w = pillWidth(targets[k].labels[0]);
				const [goal, start] = [first[0], first[first.length - 1]];
				/** @param {Port} p @param {number[]} at */
				const away = (p, at) => Math.abs(p.edge[0] - at[0]) + Math.abs(p.edge[1] - at[1]) > w;
				/** @type {((p: Port, end: string) => boolean)[]} */
				const others = [
					(p, end) => end === 'goal' || away(p, start),
					(p, end) => end === 'start' || away(p, goal),
					(p, end) => away(p, end === 'start' ? start : goal)
				];
				for (const allow of others) {
					const other = route(k, false, allow);
					if (!other) continue;
					paths[k] = other;
					pills[k] = pillOf(k, walls);
					if (pills[k]) break;
					paths[k] = first;
				}
			}
		return stuck;
	};
	// Une piste enfermée par les autres passe devant, et tout se retrace.
	for (let tries = 0; tries < 4; tries += 1) {
		paths.fill(null);
		pills.fill(null);
		const stuck = trace();
		if (stuck === undefined) break;
		order = [stuck, ...order.filter((k) => k !== stuck)];
		if (tries === 1) order.reverse();
	}

	return targets.flatMap(({ box, labels, down, color }, k) => {
		const pts = paths[k];
		if (!pts) return [];
		// Sur une petite carte, faute de place, par-dessus un bloc éteint ; jamais sur une piste ni sur ce qu'on regarde.
		if (plan.lite)
			pills[k] ??= pillOf(
				k,
				walls.filter((o) => lit.has(o.id) || o.id === box.id || o.id === source.id)
			);
		const pill = pills[k];
		return [
			{
				id: box.id,
				pts,
				color: down ? RED : color,
				label: pill?.label ?? '',
				wanted: labels.length > 0,
				at: pill ? [pill.box.x + pill.box.w / 2, pill.box.y + pill.box.h / 2] : []
			}
		];
	});
}
