const GLITCH_MS = 210;
/** Au-delà de cette hauteur, le glitch découpe des bandes fines pour ne jamais noircir la carte. */
export const TALL_GLITCH_PX = 260;
/** L'écart entre deux cadres qui glitchent l'un après l'autre : un signal qui se recale. */
export const GLITCH_STEP_MS = 35;

/** Nettoyage en cours par section ; un second glitch rapproché annule l'ancien minuteur. */
/** @type {WeakMap<Element, ReturnType<typeof setTimeout>>} */
const glitchTimers = new WeakMap();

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

/**
 * Glitch en chaîne d'un ensemble de sections : chacune démarre son décalage par `animationDelay`,
 * sans attendre la fin de la précédente ; un second appel rapproché relance la section.
 * @param {Element[]} sections
 */
export function glitchSections(sections) {
	// Hauteurs lues d'un bloc, avant de toucher aux classes ni aux délais.
	const heights = sections.map((section) => /** @type {HTMLElement} */ (section).clientHeight);
	sections.forEach((section, i) => {
		const el = /** @type {HTMLElement} */ (section);
		const previous = glitchTimers.get(section);
		if (previous) clearTimeout(previous);
		const delay = 40 + i * GLITCH_STEP_MS;
		el.classList.toggle('cw-glitch-tall', heights[i] >= TALL_GLITCH_PX);
		if (el.classList.contains('cw-glitching')) {
			el.classList.remove('cw-glitching');
			// Relit la mise en page : deux appuis rapprochés relancent bien l'animation.
			void el.offsetWidth;
		}
		el.style.animationDelay = `${delay}ms`;
		el.classList.add('cw-glitching');
		glitchTimers.set(
			section,
			setTimeout(
				() => {
					el.classList.remove('cw-glitching');
					el.style.animationDelay = '';
					glitchTimers.delete(section);
				},
				delay + GLITCH_MS + 50
			)
		);
	});
}
