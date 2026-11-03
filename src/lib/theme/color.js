/** @param {number} channel Canal sRGB, de 0 à 1. */
const linear = (channel) =>
	channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;

/** @param {string} hex `#rrggbb` */
const linearRgb = (hex) => [1, 3, 5].map((i) => linear(parseInt(hex.slice(i, i + 2), 16) / 255));

/**
 * Rapport de contraste WCAG avec un fond noir.
 * @param {string} hex
 */
export function contrastOnBlack(hex) {
	const [r, g, b] = linearRgb(hex);
	return (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05) / 0.05;
}

/** @param {string} hex */
function oklab(hex) {
	const [r, g, b] = linearRgb(hex);
	const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0514 * b);
	const m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b);
	const s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b);
	return [
		0.2105 * l + 0.7936 * m - 0.0041 * s,
		1.9779 * l - 2.4285 * m + 0.4506 * s,
		0.0259 * l + 0.7827 * m - 0.8086 * s
	];
}

/**
 * Distance perçue entre deux couleurs : l'œil les confond en dessous de 0,1 environ.
 * @param {string} a
 * @param {string} b
 */
export function oklabDistance(a, b) {
	const [l1, a1, b1] = oklab(a);
	const [l2, a2, b2] = oklab(b);
	return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}
