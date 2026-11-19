/**
 * La hauteur la plus petite d'un élément `data-stretch` : son `min-height`, ou, s'il n'est pas une
 * longueur (`min-content`), la hauteur de son contenu, mesurée en le libérant un instant.
 * @param {HTMLElement} el
 */
function stretchMin(el) {
	const min = parseFloat(getComputedStyle(el).minHeight);
	if (Number.isFinite(min)) return min;
	const { flex, height } = el.style;
	el.style.flex = 'none';
	el.style.height = 'min-content';
	const natural = el.offsetHeight;
	el.style.flex = flex;
	el.style.height = height;
	return natural;
}

/**
 * Le nombre de cases où le contenu d'une carte tient tout juste : plus que sa hauteur si elle déborde,
 * moins si de la place reste libre sous lui. Un élément `data-stretch` (la courbe de l'onduleur, les vues
 * de l'hyperviseur) prend la place qui reste : elle compte comme libre jusqu'à sa hauteur minimale.
 * Mesuré à chaque fois, pour qu'un minimum pris quand la carte était plus étroite (ses lignes passaient
 * à la ligne) ne lui reste pas une fois élargie.
 * @param {HTMLElement} element La carte (`[data-slot]`).
 * @param {number} rows Sa hauteur en cases.
 */
export function neededCells(element, rows) {
	const body = /** @type {HTMLElement} */ (element.querySelector('.panel-body') ?? element);
	if (!rows) return rows;
	// Dans le repère de l'écran : le desk posé sur sa table est réduit, ses cases aussi.
	const cell = element.getBoundingClientRect().height / rows;
	const extra = body.scrollHeight - body.clientHeight;
	// `scrollHeight` et `offsetHeight` ignorent la réduction de la table : même repère.
	if (extra > 1) return rows + Math.ceil(extra / (element.offsetHeight / rows));
	const bottom = Math.max(
		...[...body.children].map((child) => child.getBoundingClientRect().bottom)
	);
	const end =
		body.getBoundingClientRect().bottom - parseFloat(getComputedStyle(body).paddingBottom);
	const slack = [...body.querySelectorAll('[data-stretch]')].reduce((sum, node) => {
		const el = /** @type {HTMLElement} */ (node);
		const scale = el.getBoundingClientRect().height / (el.offsetHeight || 1);
		return sum + Math.max(0, el.offsetHeight - stretchMin(el)) * scale;
	}, 0);
	const spare = (Number.isFinite(bottom) ? end - bottom : 0) + slack;
	return rows - Math.max(0, Math.floor(spare / cell));
}
