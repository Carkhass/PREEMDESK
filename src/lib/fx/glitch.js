const GLITCH_MS = 210;
/** Au-delà de cette hauteur, le glitch découpe des bandes fines pour ne jamais noircir la carte. */
export const TALL_GLITCH_PX = 260;
/** L'écart entre deux cadres qui glitchent l'un après l'autre : un signal qui se recale. */
export const GLITCH_STEP_MS = 35;

/**
 * Glitch bref d'un seul cadre : les tranches d'un événement caméra, deux fois plus vite.
 * @param {Element} section
 */
export function glitchSection(section) {
	if (section.classList.contains('cw-glitching')) {
		section.classList.remove('cw-glitching');
		// Relit la mise en page : deux appuis rapprochés relancent bien l'animation.
		void (/** @type {HTMLElement} */ (section).offsetWidth);
	}
	section.classList.toggle(
		'cw-glitch-tall',
		/** @type {HTMLElement} */ (section).clientHeight >= TALL_GLITCH_PX
	);
	section.classList.add('cw-glitching');
	setTimeout(() => section.classList.remove('cw-glitching'), GLITCH_MS);
}

/**
 * Glitch de la carte qui contient `element`, puis de chaque cadre qu'elle contient (les socles de
 * Services), en léger décalé : le même signal qui se recale qu'au changement de desk. Le cadre d'une
 * carte, presque opaque, ne montre guère que ses tranches ; ce sont ses cadres intérieurs qui se
 * dédoublent en rouge et cyan.
 * @param {Element | null} element
 */
export function glitchCard(element) {
	const card = element?.closest('section');
	if (!card) return;
	glitchSection(card);
	card
		.querySelectorAll('section')
		.forEach((inner, i) => setTimeout(() => glitchSection(inner), (i + 1) * GLITCH_STEP_MS));
}
