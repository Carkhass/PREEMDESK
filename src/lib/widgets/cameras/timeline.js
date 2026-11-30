import { MAX_CLIP_SECONDS } from '#lib/providers/frigate.js';

/**
 * Ce que la chronologie de la lightbox fait jouer, sans le DOM.
 * @typedef {{ start: number, end: number, severity: 'alert' | 'detection', id: string, label: string }} Review
 * @typedef {{ from: number, to: number, spans: [number, number][], reviews: Review[] }} Timeline
 * @typedef {{ start: number, end: number, label: string, id?: string }} Replay
 */

/** Avant et après une alerte, pour voir ce qui l'amène et ce qui suit. */
const MARGIN_SECONDS = 5;
/** Un moment pris dans une plage enregistrée se revoit sur une minute. */
const MOMENT_SECONDS = 60;

/** @param {Review} review @returns {Replay} */
export const reviewReplay = (review) => ({
	id: review.id,
	label: review.label,
	start: review.start - MARGIN_SECONDS,
	end: Math.min(review.end + MARGIN_SECONDS, review.start - MARGIN_SECONDS + MAX_CLIP_SECONDS)
});

/**
 * Ce qu'un clic à l'instant `at` (en secondes) fait revoir : l'alerte la plus proche à moins de `near`
 * secondes, sinon une minute de la plage enregistrée qui le contient, sinon le début de la prochaine
 * plage à moins de `near` ; `null` si rien n'est enregistré par là.
 * @param {Timeline} timeline
 * @param {number} at
 * @param {number} near
 * @returns {Replay | null}
 */
export function replayAt(timeline, at, near) {
	const distance = (/** @type {Review} */ review) =>
		at < review.start ? review.start - at : at > review.end ? at - review.end : 0;
	const review = [...timeline.reviews].sort((a, b) => distance(a) - distance(b))[0];
	if (review && distance(review) <= near) return reviewReplay(review);
	const inside = timeline.spans.find(([start, end]) => at >= start && at < end);
	if (inside) {
		const start = Math.max(inside[0], Math.floor(at));
		return {
			start,
			end: Math.max(start + 1, Math.min(inside[1], start + MOMENT_SECONDS)),
			label: ''
		};
	}
	const next = timeline.spans.find(([start]) => start > at && start - at <= near);
	if (!next) return null;
	return { start: next[0], end: Math.min(next[1], next[0] + MOMENT_SECONDS), label: '' };
}

/**
 * L'alerte d'avant ou d'après celle qu'on revoit ; sans revue en cours, la plus récente.
 * @param {Timeline} timeline
 * @param {Replay | null} current
 * @param {-1 | 1} step
 * @returns {Review | null}
 */
export function stepReview(timeline, current, step) {
	const list = timeline.reviews;
	if (!list.length) return null;
	if (!current) return list.at(-1) ?? null;
	const at = current.id
		? list.findIndex((review) => review.id === current.id)
		: step > 0
			? list.findIndex((review) => review.start > current.start) - 1
			: list.findLastIndex((review) => review.start < current.start) + 1;
	return list[at + step] ?? null;
}
