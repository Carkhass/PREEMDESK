/**
 * Fait défiler seul un `.cw-clip` dont le texte ne tient pas dans sa largeur. Un texte qui tient ne
 * bouge pas. Si les animations sont coupées, une infobulle donne le texte complet à la place.
 * @param {HTMLElement} clip
 * @param {string} text Le texte affiché : la mesure est refaite quand il change.
 */
export function autoScroll(clip, text) {
	function fit() {
		const inner = /** @type {HTMLElement | null} */ (clip.firstElementChild);
		const shift = (inner?.offsetWidth ?? 0) - clip.clientWidth;
		const still =
			clip.closest('.still') !== null || matchMedia('(prefers-reduced-motion: reduce)').matches;
		const clipped = shift > 4;
		clip.title = clipped && still ? text : '';
		clip.classList.toggle('run', clipped && !still);
		if (!clipped) return;
		clip.style.setProperty('--shift', `${-shift}px`);
		clip.style.setProperty('--marquee-time', `${Math.max(3, shift / 20)}s`);
	}

	const observer = new ResizeObserver(fit);
	observer.observe(clip);
	// Le texte peut changer de longueur sans que son cadre bouge.
	if (clip.firstElementChild) observer.observe(clip.firstElementChild);
	return {
		/** @param {string} next */
		update(next) {
			text = next;
			fit();
		},
		destroy() {
			observer.disconnect();
		}
	};
}
