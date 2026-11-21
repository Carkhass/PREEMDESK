const GLYPHS = '!<>-_\\/[]{}=+*^?#01ABCDEFXYZ';

/**
 * Texte en cours de décodage : le début est déjà lisible, la suite reste brouillée.
 * @param {string} text
 * @param {number} progress De 0 à 1.
 * @param {() => number} [random]
 */
export function scramble(text, progress, random = Math.random) {
	const fixed = Math.floor(Math.min(1, Math.max(0, progress)) * text.length);
	let out = '';
	for (let i = 0; i < text.length; i++) {
		// Les blancs restent : un mot ne déborde pas sur l'autre, une ligne ne fusionne pas avec la suivante.
		out += i < fixed || /\s/.test(text[i]) ? text[i] : GLYPHS[Math.floor(random() * GLYPHS.length)];
	}
	return out;
}

/**
 * Anime un décodage en rAF ; renvoie de quoi l'interrompre.
 * @param {string} text
 * @param {number} ms
 * @param {(value: string) => void} onFrame
 */
export function decode(text, ms, onFrame) {
	const start = performance.now();
	let raf = requestAnimationFrame(function step(now) {
		const progress = Math.min(1, (now - start) / ms);
		onFrame(scramble(text, progress));
		if (progress < 1) raf = requestAnimationFrame(step);
	});
	return () => cancelAnimationFrame(raf);
}
