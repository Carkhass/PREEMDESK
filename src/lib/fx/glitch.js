const GLITCH_MS = 210;
/** Au-delà de cette hauteur, le glitch découpe des bandes fines pour ne jamais noircir la carte. */
export const TALL_GLITCH_PX = 260;
/** L'écart entre deux cadres qui glitchent l'un après l'autre : un signal qui se recale. */
export const GLITCH_STEP_MS = 35;
// Au plus ce temps d'animation par image affichée, pour ne sauter aucune pose quand la page rame.
const GLITCH_FRAME_MS = 30;

/** Jeton du dernier appel par section ; un second appel rapproché annule l'ancien défilé. */
/** @type {WeakMap<Element, object>} */
const glitchTokens = new WeakMap();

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
 * Glitch en chaîne d'un ensemble de sections : chacune démarre son décalage par `animationDelay` ;
 * une seule boucle d'images avance chaque animation par pas de au plus GLITCH_FRAME_MS, pour que
 * toutes les poses restent visibles même quand la page rame. Un second appel rapproché annule l'ancien.
 * @param {Element[]} sections
 */
export function glitchSections(sections) {
	// Hauteurs lues d'un bloc, avant de toucher aux classes ni aux délais.
	const heights = sections.map((section) => /** @type {HTMLElement} */ (section).clientHeight);
	const token = {};
	/** @type {{ el: HTMLElement, section: Element, delay: number, animation: Animation, t: number }[]} */
	const running = [];
	sections.forEach((section, i) => {
		const el = /** @type {HTMLElement} */ (section);
		const delay = 40 + i * GLITCH_STEP_MS;
		glitchTokens.set(section, token);
		el.classList.toggle('cw-glitch-tall', heights[i] >= TALL_GLITCH_PX);
		if (el.classList.contains('cw-glitching')) {
			el.classList.remove('cw-glitching');
			// Relit la mise en page : deux appuis rapprochés relancent bien l'animation.
			void el.offsetWidth;
		}
		el.style.animationDelay = `${delay}ms`;
		el.classList.add('cw-glitching');
		const animation = el
			.getAnimations()
			.find((a) =>
				String(/** @type {CSSAnimation} */ (a).animationName ?? '').startsWith('cw-glitch'),
			);
		if (!animation) {
			el.classList.remove('cw-glitching');
			el.style.animationDelay = '';
			glitchTokens.delete(section);
			return;
		}
		animation.pause();
		running.push({ el, section, delay, animation, t: 0 });
	});
	if (!running.length) return;
	/** @type {number | null} */
	let last = null;
	const step = (/** @param {number} now */ now) => {
		const dt = last === null ? 0 : now - last;
		last = now;
		let left = false;
		running.forEach((r) => {
			if (glitchTokens.get(r.section) !== token) return; // un second appel a pris la main
			left = true;
			if (r.t < r.delay) r.t = Math.min(r.delay, r.t + dt);
			else r.t += Math.min(dt, GLITCH_FRAME_MS);
			r.animation.currentTime = r.t;
			if (r.t >= r.delay + GLITCH_MS) {
				r.el.classList.remove('cw-glitching');
				r.el.style.animationDelay = '';
				glitchTokens.delete(r.section);
			}
		});
		if (left) requestAnimationFrame(step);
	};
	requestAnimationFrame(step);
}
