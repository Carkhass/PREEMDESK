/**
 * Au survol ou au focus, fait défiler les textes `.cw-clip` qui ne tiennent pas dans leur
 * largeur. Rien ne tourne au repos, et un texte qui tient ne bouge pas. Si les animations
 * sont coupées, une infobulle donne le texte complet à la place.
 * @param {HTMLElement} node
 * @param {string} fullText
 */
export function marquee(node, fullText) {
	let text = fullText;
	/** Ceux que ce survol fait défiler : les autres ont leur propre défilement (`autoScroll`). @type {Element[]} */
	let started = [];

	function start() {
		const still =
			node.closest('.still') !== null || matchMedia('(prefers-reduced-motion: reduce)').matches;
		node.title = still ? text : '';
		if (still) return;
		for (const clip of node.querySelectorAll('.cw-clip:not(.run)')) {
			const inner = /** @type {HTMLElement | null} */ (clip.firstElementChild);
			const shift = (inner?.offsetWidth ?? 0) - clip.clientWidth;
			if (shift <= 4) continue;
			const style = /** @type {HTMLElement} */ (clip).style;
			style.setProperty('--shift', `${-shift}px`);
			style.setProperty('--marquee-time', `${Math.max(2.5, shift / 25)}s`);
			clip.classList.add('run');
			started.push(clip);
		}
	}
	function stop() {
		for (const clip of started) clip.classList.remove('run');
		started = [];
	}

	node.addEventListener('pointerenter', start);
	node.addEventListener('pointerleave', stop);
	node.addEventListener('focusin', start);
	node.addEventListener('focusout', stop);
	return {
		/** @param {string} value */
		update(value) {
			text = value;
		},
		destroy() {
			node.removeEventListener('pointerenter', start);
			node.removeEventListener('pointerleave', stop);
			node.removeEventListener('focusin', start);
			node.removeEventListener('focusout', stop);
		}
	};
}
