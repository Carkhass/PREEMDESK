/** Contrôle des liens d'un Plan 2D, au repos ou pour une machine isolée : ce qu'un œil ne doit jamais avoir à démêler. */
import { pillWidth, PILL_H } from '../../src/lib/widgets/topology/blueprint.js';
import { focusLinks, wallsOf } from '../../src/lib/widgets/topology/lanes.js';

/** @typedef {import('../../src/lib/widgets/topology/blueprint.js').Plan} Plan */
/** @typedef {{ x: number, y: number, w: number, h: number }} Box */
/** @typedef {{ net: string, pts: number[][], label?: string, at?: number[] }} Wire */

/** @param {Wire} wire @returns {(Box & { net: string })[]} */
const segments = ({ net, pts }) =>
	pts
		.slice(1)
		.map(([bx, by], i) => ({
			net,
			x: Math.min(pts[i][0], bx),
			y: Math.min(pts[i][1], by),
			w: Math.abs(pts[i][0] - bx),
			h: Math.abs(pts[i][1] - by)
		}))
		.filter((s) => s.w + s.h > 0.5);
/** @param {Box} a @param {Box} b @param {number} by De combien ils doivent se recouvrir. */
const over = (a, b, by) =>
	a.x < b.x + b.w - by && a.x + a.w > b.x + by && a.y < b.y + b.h - by && a.y + a.h > b.y + by;

/**
 * @param {Plan} plan @param {string} [id] La machine isolée ; sans elle, les liens au repos.
 * @returns {{ bad: string[], gap: number, crossings: number, turns: number, unlabelled: number }}
 */
export function linkFaults(plan, id) {
	const walls = [...wallsOf(plan), ...plan.signs];
	const boxes = [...plan.tiles.filter((o) => !o.cell), ...plan.panels, ...plan.blocks];
	const traces = id ? focusLinks(plan, id) : [];
	/** @type {Wire[]} */
	const wires = id ? traces.map((t) => ({ ...t, net: t.id })) : plan.links;
	const all = wires.flatMap(segments);
	/** @type {Set<string>} */
	const bad = new Set();
	let gap = Infinity;
	let crossings = 0;
	all.forEach((a, i) => {
		const flat = a.w > a.h;
		if (a.w > 0.6 && a.h > 0.6) bad.add(`${a.net} de biais`);
		for (const o of walls)
			if (over(a, { ...o, x: o.x + 1.5, y: o.y + 1.5, w: o.w - 3, h: o.h - 3 }, 0))
				bad.add(`${a.net} traverse ${o.id}`);
		// Près de la légende, un trait se lit comme un de ses repères.
		for (const o of plan.signs)
			if (over(a, o, plan.lite || o.id === 'title' ? -3 : -5)) bad.add(`${a.net} touche ${o.id}`);
		for (const b of all.slice(i + 1)) {
			if (a.net === b.net) continue;
			if (b.w > b.h === flat) {
				const [from, to, side] = flat
					? [Math.max(a.x, b.x), Math.min(a.x + a.w, b.x + b.w), Math.abs(a.y - b.y)]
					: [Math.max(a.y, b.y), Math.min(a.y + a.h, b.y + b.h), Math.abs(a.x - b.x)];
				if (to < from) continue;
				gap = Math.min(gap, side);
				if (side < plan.lane - 0.1) bad.add(`${a.net} longe ${b.net} à ${side.toFixed(1)}`);
			} else if (over(a, b, 0)) crossings += 1;
		}
	});
	/** @type {(Box & { net: string })[]} */
	const pills = wires.flatMap(({ net, label, at }) =>
		label && at
			? [
					{
						net,
						x: at[0] - pillWidth(label) / 2,
						y: at[1] - PILL_H / 2,
						w: pillWidth(label),
						h: PILL_H
					}
				]
			: []
	);
	pills.forEach((p, i) => {
		for (const o of walls) if (over(p, o, 0)) bad.add(`pastille de ${p.net} sur ${o.id}`);
		for (const s of all)
			if (s.net !== p.net && over(p, s, 0)) bad.add(`pastille de ${p.net} sur ${s.net}`);
		for (const o of pills.slice(i + 1))
			if (over(p, o, 0)) bad.add(`pastille sur pastille : ${p.net}`);
	});
	// Un bout de trait tient toujours à un bloc, ou à un trait du même réseau qui repart ailleurs : deux pistes qui
	// partent ensemble du même vide ne se tiennent pas l'une l'autre.
	for (const { net, pts } of wires)
		for (const [x, y] of [pts[0], pts[pts.length - 1]]) {
			const held = boxes.some((o) => over({ x, y, w: 0, h: 0 }, o, -1));
			const ways = new Set(
				all
					.filter((s) => s.net === net && over({ x, y, w: 0, h: 0 }, s, -1))
					.flatMap((s) => [
						...(s.x < x - 1 ? ['gauche'] : []),
						...(s.x + s.w > x + 1 ? ['droite'] : []),
						...(s.y < y - 1 ? ['haut'] : []),
						...(s.y + s.h > y + 1 ? ['bas'] : [])
					])
			);
			if (!held && ways.size < 2) bad.add(`bout orphelin : ${net}`);
		}
	return {
		bad: [...bad],
		gap,
		crossings,
		turns: wires.reduce((n, w) => n + w.pts.length - 2, 0),
		unlabelled:
			plan.model.links.length && id ? traces.filter((t) => t.wanted && !t.label).length : 0
	};
}
