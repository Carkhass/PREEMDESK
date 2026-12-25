/** Écart minimal entre un menu et le bord de l'écran. */
export const MENU_MARGIN_PX = 8;

/**
 * Où poser un menu ouvert depuis un bouton, sans qu'il sorte de l'écran : sous le bouton s'il y tient, sinon
 * au-dessus, sinon du côté le plus grand, réduit à sa place (`maxHeight`, il défile alors).
 * @param {{ top: number, bottom: number, left: number, right?: number }} box Le bouton.
 * @param {{ width: number, height: number }} size Le menu, à sa taille naturelle.
 * @param {{ width: number, height: number }} view L'écran.
 * @param {number} [gap] L'écart entre le bouton et le menu.
 * @param {'start' | 'end'} [align] Aligne le bord gauche ('start') ou droit ('end') sur le bouton.
 * @returns {{ top: number, left: number, maxHeight: number | null }}
 */
export function menuSpot(box, size, view, gap = 4, align = 'start') {
	const margin = MENU_MARGIN_PX;
	const rawLeft = align === 'end' ? (box.right ?? box.left) - size.width : box.left;
	const left = Math.max(margin, Math.min(rawLeft, view.width - size.width - margin));
	const below = view.height - margin - (box.bottom + gap);
	const above = box.top - gap - margin;
	if (size.height <= below) return { top: box.bottom + gap, left, maxHeight: null };
	if (size.height <= above) return { top: box.top - gap - size.height, left, maxHeight: null };
	return below >= above
		? { top: box.bottom + gap, left, maxHeight: Math.max(0, below) }
		: { top: margin, left, maxHeight: Math.max(0, above) };
}

/**
 * Pose `menu` (un popover en `position: fixed`) près de `anchor`, dans l'écran.
 * @param {Element} anchor
 * @param {HTMLElement} menu
 * @param {number} [gap]
 * @param {'start' | 'end'} [align]
 */
export function placeMenu(anchor, menu, gap, align = 'start') {
	// Mesuré à sa taille naturelle : une réduction d'une ouverture précédente ne compte pas.
	menu.style.maxHeight = '';
	menu.style.overflowY = '';
	const spot = menuSpot(
		anchor.getBoundingClientRect(),
		{ width: menu.offsetWidth, height: menu.offsetHeight },
		{ width: document.documentElement.clientWidth, height: innerHeight },
		gap,
		align
	);
	menu.style.top = `${spot.top}px`;
	menu.style.left = `${spot.left}px`;
	if (spot.maxHeight !== null) {
		menu.style.maxHeight = `${spot.maxHeight}px`;
		menu.style.overflowY = 'auto';
	}
}
