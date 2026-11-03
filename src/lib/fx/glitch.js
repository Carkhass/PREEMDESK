const GLITCH_MS = 210;

/**
 * Glitch bref de la carte qui contient `element` : les tranches d'un événement caméra, deux
 * fois plus vite.
 * @param {Element | null} element
 */
export function glitchCard(element) {
	const card = element?.closest('section');
	if (!card) return;
	card.classList.remove('cw-glitching');
	// Relit la mise en page : deux appuis rapprochés relancent bien l'animation.
	void (/** @type {HTMLElement} */ (card).offsetWidth);
	card.classList.add('cw-glitching');
	setTimeout(() => card.classList.remove('cw-glitching'), GLITCH_MS);
}
