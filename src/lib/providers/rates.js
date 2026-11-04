const MIN_INTERVAL_MS = 1000;

/**
 * Transforme des compteurs cumulés en débits. Le premier relevé ne donne rien : un débit se mesure
 * entre deux points. Un compteur qui recule (service redémarré) repart de zéro sans fausse valeur.
 * @param {() => number} [now] Millisecondes.
 * @returns {(key: string, counter: number | null | undefined) => number | null} Unités par seconde.
 */
export function createRates(now = Date.now) {
	/** @type {Map<string, { value: number, at: number, rate: number | null }>} */
	const seen = new Map();
	return (key, counter) => {
		if (typeof counter !== 'number' || !Number.isFinite(counter)) {
			seen.delete(key);
			return null;
		}
		const at = now();
		const last = seen.get(key);
		if (last && at - last.at < MIN_INTERVAL_MS) return last.rate;
		const rate =
			last && counter >= last.value ? ((counter - last.value) * 1000) / (at - last.at) : null;
		seen.set(key, { value: counter, at, rate });
		return rate;
	};
}
