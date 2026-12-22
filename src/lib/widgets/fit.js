/**
 * Le nombre de cases où le contenu d'une carte tient tout juste. Plus que sa hauteur si elle déborde ;
 * sinon, la plus petite hauteur où rien ne défile ni n'est coupé, essayée pour de bon : la carte prend
 * un instant chaque hauteur (une mise en page, rien ne se dessine), et ses formes serrées se déclenchent
 * comme à l'écran (`@container card`, tailles en `cqh`). Par dichotomie, de 1 à sa hauteur. Mesuré à
 * chaque fois, pour qu'un minimum pris quand la carte était plus étroite (ses lignes passaient à la
 * ligne) ne lui reste pas une fois élargie.
 * @param {HTMLElement} element La carte (`[data-slot]`).
 * @param {number} rows Sa hauteur en cases.
 */
export function neededCells(element, rows) {
	const body = /** @type {HTMLElement} */ (element.querySelector('.panel-body') ?? element);
	if (!rows) return rows;
	const scrolls = (/** @type {Element} */ node) =>
		/(auto|scroll)/.test(getComputedStyle(node).overflowY);
	// Un corps qui ne défile pas (la météo laisse sa température monter dans l'en-tête) ne déborde pas.
	const extra = scrolls(body) ? body.scrollHeight - body.clientHeight : 0;
	// `scrollHeight` et `offsetHeight` ignorent la réduction de la table : même repère. Une estimation
	// seulement, essayée ensuite : plus haute, la carte quitte sa forme serrée et son contenu grandit
	// (l'onduleur retrouve sa batterie dessinée).
	const guess = extra > 1 ? rows + Math.ceil(extra / (element.offsetHeight / rows)) : rows;

	const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
	const gap =
		parseFloat(getComputedStyle(element.closest('.plateau') ?? element).rowGap) || 0.75 * rem;
	const pitch = (element.offsetHeight + gap) / rows;
	// Ce qui se dessine : les éléments sans enfant (un texte, un trait, un dessin), hors des menus fermés.
	const leaves = [...element.querySelectorAll('*')].filter(
		(node) =>
			(!node.children.length || node.tagName === 'svg' || node.tagName === 'CANVAS') &&
			// L'heure du relevé est gravée dans le trait du bas : elle dépasse exprès.
			!node.closest('[popover], .card-state')
	);
	// Ce qui peut défiler : le corps de la carte, et ses listes (les cibles du débit).
	const scrollers = [body, ...element.querySelectorAll('*')].filter(scrolls);
	const { flex, height } = element.style;
	const fits = (/** @type {number} */ r) => {
		element.style.flex = 'none';
		element.style.height = `${r * pitch - gap}px`;
		if (scrollers.some((node) => node.scrollHeight > node.clientHeight + 1)) return false;
		// Sans défiler, un contenu peut aussi être coupé par le cadre de la carte.
		const floor = element.getBoundingClientRect().bottom + 1;
		return leaves.every((node) => {
			const rect = node.getBoundingClientRect();
			return !rect.height || rect.bottom <= floor;
		});
	};
	// Qui ne tient pas à sa hauteur grandit, même si une hauteur plus basse lui rendait sa forme serrée :
	// sinon elle resterait là, à défiler (la BOX tient en 11 cases, pas en 12 ni 13, de nouveau en 14).
	let low = fits(rows) ? 1 : rows + 1;
	let high = Math.max(guess, low);
	// Coupée par son cadre ou plus grande que l'estimation : elle grandit jusqu'à ce que tout tienne.
	while (!fits(high) && high < Math.max(rows * 2, guess + rows)) high += 1;
	while (low < high) {
		const mid = Math.floor((low + high) / 2);
		if (fits(mid)) high = mid;
		else low = mid + 1;
	}
	element.style.flex = flex;
	element.style.height = height;
	return high;
}
