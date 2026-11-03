/** Affiché à la place d'une valeur absente : jamais de `NaN` à l'écran. */
export const NO_VALUE = '—';

/**
 * @param {unknown} value
 * @returns {value is number}
 */
function isNumber(value) {
	return typeof value === 'number' && Number.isFinite(value);
}

/**
 * Pourcentage borné de `used` sur `total`, 0 si le calcul est impossible.
 * @param {unknown} used
 * @param {unknown} total
 */
export function ratio(used, total) {
	if (!isNumber(used) || !isNumber(total) || total <= 0) return 0;
	return Math.min(100, Math.max(0, (used / total) * 100));
}

/**
 * @param {unknown} value
 * @param {number} [digits]
 */
export function percent(value, digits = 0) {
	return isNumber(value) ? `${value.toFixed(digits)}%` : NO_VALUE;
}

/**
 * @param {unknown} value
 * @param {string} unit
 */
export function withUnit(value, unit) {
	return isNumber(value) ? `${value} ${unit}` : NO_VALUE;
}

/**
 * Largeur CSS d'une barre, bornée à 0–100 %.
 * @param {unknown} value
 */
export function barWidth(value) {
	return `${isNumber(value) ? Math.min(100, Math.max(0, value)) : 0}%`;
}

/**
 * Points d'une courbe SVG, valeurs 0–100 sur un repère `width` × 100.
 * Une valeur absente est traitée comme 0 pour ne jamais casser le tracé.
 * @param {unknown[]} values
 * @param {number} width
 */
export function polylinePoints(values, width) {
	if (values.length < 2) return '';
	const step = width / (values.length - 1);
	return values
		.map((value, i) => {
			const y = 100 - (isNumber(value) ? Math.min(100, Math.max(0, value)) : 0);
			return `${(i * step).toFixed(1)},${y.toFixed(1)}`;
		})
		.join(' ');
}
