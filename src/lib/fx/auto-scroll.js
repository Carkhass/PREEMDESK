/**
 * Le temps qu'un cadre cesse de bouger avant d'être remesuré. Pendant qu'un socle de Services s'ouvre,
 * ses pastilles changent de largeur à chaque image : les remesurer à chaque fois ferait démarrer puis
 * arrêter leur défilement en plein mouvement, et recalculer la page autant de fois qu'il y a de pastilles.
 */
const SETTLE_MS = 160;

/**
 * @typedef {{ measure: () => number, apply: (shift: number) => void }} Fit
 */

/** Les cadres à remesurer à la prochaine image. @type {Set<Fit>} */
const waiting = new Set();
/** @type {number | undefined} */
let frame;

/** Toutes les mesures d'abord, puis toutes les écritures : une seule mise en page pour tous. */
function flush() {
	frame = undefined;
	const fits = [...waiting];
	waiting.clear();
	const shifts = fits.map((fit) => fit.measure());
	fits.forEach((fit, index) => fit.apply(shifts[index]));
}

/** @param {Fit} fit */
function queue(fit) {
	waiting.add(fit);
	frame ??= requestAnimationFrame(flush);
}

/**
 * Fait défiler seul un `.cw-clip` dont le texte ne tient pas dans sa largeur. Un texte qui tient ne
 * bouge pas. Si les animations sont coupées, une infobulle donne le texte complet à la place.
 * @param {HTMLElement} clip
 * @param {string} text Le texte affiché : la mesure est refaite quand il change.
 */
export function autoScroll(clip, text) {
	/** @type {Fit} */
	const fit = {
		measure() {
			const inner = /** @type {HTMLElement | null} */ (clip.firstElementChild);
			return (inner?.offsetWidth ?? 0) - clip.clientWidth;
		},
		apply(shift) {
			const still =
				clip.closest('.still') !== null || matchMedia('(prefers-reduced-motion: reduce)').matches;
			const clipped = shift > 4;
			// Rien n'est réécrit qui n'a pas changé : chaque écriture relance le calcul de la page.
			const title = clipped && still ? text : '';
			if (clip.title !== title) clip.title = title;
			clip.classList.toggle('run', clipped && !still);
			if (!clipped) return;
			// 25 px par seconde sur les trois cinquièmes du tour, le reste en pauses : cinq secondes au moins.
			const values = { '--shift': `${-shift}px`, '--marquee-time': `${Math.max(5, shift / 15)}s` };
			for (const [name, value] of Object.entries(values)) {
				if (clip.style.getPropertyValue(name) !== value) clip.style.setProperty(name, value);
			}
		}
	};

	/** @type {ReturnType<typeof setTimeout> | undefined} */
	let settle;
	let measured = false;
	const observer = new ResizeObserver(() => {
		// La première mesure part tout de suite ; les suivantes attendent que le cadre se pose.
		if (!measured) {
			measured = true;
			queue(fit);
			return;
		}
		clearTimeout(settle);
		settle = setTimeout(() => queue(fit), SETTLE_MS);
	});
	observer.observe(clip);
	// Le texte peut changer de longueur sans que son cadre bouge.
	if (clip.firstElementChild) observer.observe(clip.firstElementChild);
	return {
		/** @param {string} next */
		update(next) {
			text = next;
			queue(fit);
		},
		destroy() {
			observer.disconnect();
			clearTimeout(settle);
			waiting.delete(fit);
		}
	};
}
