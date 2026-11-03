/**
 * Calendrier : les titres vont à la ligne tant que la case a de la place. Une case trop pleine
 * passe à une ligne par titre, qui défile si elle est trop longue, et sa liste monte et descend
 * si elle dépasse encore. Si les animations sont coupées, une infobulle donne le titre complet.
 * @param {HTMLElement} node Case, avec sa liste `.track` en enfant direct.
 * @param {unknown} [data] Données du jour : la mesure est refaite quand elles changent.
 */
export function fitDay(node, data) {
	const track = /** @type {HTMLElement} */ (node.firstElementChild);

	function fit() {
		node.classList.remove('full');
		track.classList.remove('roll');
		for (const clip of node.querySelectorAll('.cw-clip')) clip.classList.remove('run');
		if (node.scrollHeight <= node.clientHeight + 1) return;

		node.classList.add('full');
		const still =
			node.closest('.still') !== null || matchMedia('(prefers-reduced-motion: reduce)').matches;

		for (const clip of node.querySelectorAll('.cw-clip')) {
			const inner = /** @type {HTMLElement} */ (clip.firstElementChild);
			const shift = inner.offsetWidth - clip.clientWidth;
			/** @type {HTMLElement} */ (clip).title = still ? (inner.textContent ?? '') : '';
			if (still || shift <= 4) continue;
			const style = /** @type {HTMLElement} */ (clip).style;
			style.setProperty('--shift', `${-shift}px`);
			style.setProperty('--marquee-time', `${Math.max(3, shift / 20)}s`);
			clip.classList.add('run');
		}

		const overflow = track.offsetHeight - node.clientHeight;
		if (!still && overflow > 1) {
			track.style.setProperty('--roll', `${-overflow}px`);
			track.style.setProperty('--roll-time', `${Math.max(4, overflow / 8)}s`);
			track.classList.add('roll');
		}
	}

	const observer = new ResizeObserver(fit);
	observer.observe(node);
	return {
		/** @param {unknown} next */
		update(next) {
			if (next !== data) {
				data = next;
				fit();
			}
		},
		destroy() {
			observer.disconnect();
		}
	};
}
