/** La puce d'une anecdote : une matrice de 8 × 9 cases tirée de son sujet, toujours la même pour le même sujet. */
export const SHARD_COLS = 8;
const SHARD_ROWS = 9;
const PRIME = 2147483647;

/**
 * @param {string} subject
 * @returns {{ x: number, y: number, tone: 'acc' | 'sec', level: number }[]}
 */
export function shardCells(subject) {
	let h = 7;
	for (const char of subject) h = (h * 31 + (char.codePointAt(0) ?? 0)) % PRIME;
	return Array.from({ length: SHARD_COLS * SHARD_ROWS }, (_, i) => {
		h = (h * 16807) % PRIME;
		const v = h / PRIME;
		return {
			x: i % SHARD_COLS,
			y: Math.floor(i / SHARD_COLS),
			tone: v > 0.86 ? 'sec' : 'acc',
			level: v > 0.5 ? 0.95 : v > 0.3 ? 0.35 : 0.08
		};
	});
}

/**
 * Les deux genres en alternance : une anecdote, une année, une anecdote…
 * @template {{ kind: string }} T
 * @param {T[]} items
 */
export function alternate(items) {
	const facts = items.filter((item) => item.kind === 'dyk');
	const today = items.filter((item) => item.kind === 'today');
	return Array.from({ length: Math.max(facts.length, today.length) }, (_, i) => [
		facts[i],
		today[i]
	])
		.flat()
		.filter(Boolean);
}
