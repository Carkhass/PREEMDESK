const WINDOW = 4;

/**
 * Pics d'une série : maximums locaux qui dépassent nettement ce qui les entoure,
 * du plus haut au plus bas. Les valeurs absentes ne comptent jamais comme un pic.
 * @param {unknown[]} values
 * @param {{ minRise?: number, limit?: number }} [options]
 * @returns {{ index: number, value: number }[]}
 */
export function findPeaks(values, { minRise = 8, limit = 3 } = {}) {
	const numbers = values.map((value) =>
		typeof value === 'number' && Number.isFinite(value) ? value : null
	);
	/** @param {number} from @param {number} to */
	const lowest = (from, to) => {
		const around = numbers.slice(Math.max(0, from), Math.max(0, to)).filter((n) => n !== null);
		return around.length ? Math.min(...around) : null;
	};

	/** @type {{ index: number, value: number }[]} */
	const peaks = [];
	numbers.forEach((value, index) => {
		if (value === null) return;
		const previous = numbers[index - 1] ?? -Infinity;
		const next = numbers[index + 1] ?? -Infinity;
		if (value <= previous || value < next) return;
		const left = lowest(index - WINDOW, index);
		const right = lowest(index + 1, index + 1 + WINDOW);
		const base = Math.max(left ?? -Infinity, right ?? -Infinity);
		if (base !== -Infinity && value - base >= minRise) peaks.push({ index, value });
	});
	return peaks.sort((a, b) => b.value - a.value).slice(0, limit);
}

/**
 * Place les étiquettes en pourcentage du tracé et retire celles qui en chevauchent une
 * plus haute. Les séries sont données par ordre de priorité.
 * @param {{ values: unknown[], color: string }[]} series
 * @returns {{ key: string, x: number, y: number, value: number, color: string }[]}
 */
export function peakLabels(series) {
	/** @type {{ key: string, x: number, y: number, value: number, color: string }[]} */
	const labels = [];
	series.forEach(({ values, color }, s) => {
		for (const { index, value } of findPeaks(values)) {
			const x = (index / Math.max(1, values.length - 1)) * 100;
			const y = 100 - Math.min(100, Math.max(0, value));
			const crowded = labels.some((l) => Math.abs(l.x - x) < 5 && Math.abs(l.y - y) < 14);
			if (!crowded) labels.push({ key: `${s}-${index}`, x, y, value, color });
		}
	});
	return labels;
}
