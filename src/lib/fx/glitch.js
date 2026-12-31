export const GLITCH_MS = 210;
/** Au-delà de cette hauteur, le glitch découpe des bandes qui ne masquent jamais plus d'un tiers. */
export const TALL_GLITCH_PX = 260;
/** L'écart entre deux cadres qui glitchent l'un après l'autre : un signal qui se recale. */
export const GLITCH_STEP_MS = 35;
/** Budget maximal d'étalement des départs pour que toute la cascade finisse ~500 ms après l'arrivée. */
const GLITCH_SPREAD_MS = 280;
/** Seuil d'une image fluide avant de lancer la cascade, et attente maximale. */
const SMOOTH_FRAME_MS = 50;
const SMOOTH_TIMEOUT_MS = 300;

/** Minuteries de nettoyage en cours par élément : évite qu'un ancien retrait ne coupe un nouveau glitch. */
/** @type {WeakMap<Element, ReturnType<typeof setTimeout>>} */
const clearTimers = new WeakMap();

/**
 * Retire l'état de glitch d'un élément et annule son nettoyage en attente.
 * @param {Element} section
 */
export function resetGlitch(section) {
	const prev = clearTimers.get(section);
	if (prev !== undefined) {
		clearTimeout(prev);
		clearTimers.delete(section);
	}
	const el = /** @type {HTMLElement} */ (section);
	el.classList.remove('cw-glitching');
	el.style.animationDelay = '';
}

/**
 * Glitch bref d'un seul cadre, en animation CSS normale (aucune lecture de géométrie sur les
 * panneaux qui portent déjà `cw-glitch-tall` depuis leur ResizeObserver).
 * @param {Element} section
 */
export function glitchSection(section) {
	const el = /** @type {HTMLElement} */ (section);
	const restarting = el.classList.contains('cw-glitching');
	resetGlitch(el);
	const start = () => {
		el.classList.add('cw-glitching');
		clearTimers.set(
			el,
			setTimeout(() => resetGlitch(el), GLITCH_MS + 40)
		);
	};
	if (restarting) requestAnimationFrame(start);
	else start();
}

/**
 * Glitch de la carte qui contient `element`, puis de chaque cadre qu'elle contient (les socles de
 * Services), en léger décalé : le même signal qui se recale qu'au changement de desk.
 * @param {Element | null} element
 */
export function glitchCard(element) {
	const card = element?.closest('section');
	if (!card) return;
	glitchSection(card);
	card
		.querySelectorAll('section.cw-socle, section.manager')
		.forEach((inner, i) => setTimeout(() => glitchSection(inner), (i + 1) * GLITCH_STEP_MS));
}

/**
 * Attend que la page soit fluide (deux images de suite à moins de 50 ms), borné à `maxWait` ms.
 * @param {number} [maxWait]
 * @returns {Promise<void>}
 */
export function waitSmooth(maxWait = SMOOTH_TIMEOUT_MS) {
	return new Promise((resolve) => {
		const started = performance.now();
		let last = started;
		let good = 0;
		let done = false;
		const finish = () => {
			if (done) return;
			done = true;
			clearTimeout(timer);
			resolve();
		};
		const timer = setTimeout(finish, maxWait);
		/** @param {number} now */
		const frame = (now) => {
			if (done) return;
			const dt = now - last;
			last = now;
			good = dt < SMOOTH_FRAME_MS ? good + 1 : 0;
			if (good >= 2 || now - started >= maxWait) {
				finish();
				return;
			}
			requestAnimationFrame(frame);
		};
		requestAnimationFrame(frame);
	});
}

/**
 * Glitch en chaîne d'un ensemble de sections (cartes et cadres intérieurs) par animation CSS normale,
 * sans lecture de géométrie ni boucle d'images : chaque section reçoit son `animationDelay`, réduit
 * automatiquement s'il y en a beaucoup pour tout terminer ~500 ms après l'arrivée.
 * Retourne la durée totale (en ms) jusqu'à la fin du dernier glitch.
 * @param {Element[]} sections
 * @returns {number}
 */
export function glitchSections(sections) {
	if (!sections.length) return 0;
	const step =
		sections.length > 1
			? Math.min(GLITCH_STEP_MS, Math.floor(GLITCH_SPREAD_MS / (sections.length - 1)))
			: 0;
	sections.forEach((section, i) => {
		const el = /** @type {HTMLElement} */ (section);
		const delay = i * step;
		resetGlitch(el);
		el.style.animationDelay = delay ? `${delay}ms` : '';
		el.classList.add('cw-glitching');
		clearTimers.set(
			el,
			setTimeout(() => resetGlitch(el), delay + GLITCH_MS + 40)
		);
	});
	return (sections.length - 1) * step + GLITCH_MS;
}
