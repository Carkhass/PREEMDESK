/** Le pas d'une boucle figée (mode léger, mouvement réduit) : elle guette seulement un changement. */
export const STILL_MS = 500;

/**
 * Une boucle d'animation qui ne tourne que lorsque son élément est à l'écran : une carte sous le bord
 * (pile du téléphone, plateau qui déborde) ne réveille plus la page. Chaque image réveillée coûte un
 * recalcul de la page : `frame` rend le temps à attendre avant la suivante (rien : l'image d'après).
 * @param {Element} element
 * @param {(now: number) => number | void} frame
 * @returns {() => void} Arrête la boucle.
 */
export function frameLoop(element, frame) {
	let id = 0;
	/** @type {ReturnType<typeof setTimeout> | undefined} */
	let timer;
	/** @param {number} now */
	const tick = (now) => {
		const wait = frame(now);
		if (wait && wait > 0) timer = setTimeout(() => (id = requestAnimationFrame(tick)), wait);
		else id = requestAnimationFrame(tick);
	};
	const stop = () => {
		cancelAnimationFrame(id);
		clearTimeout(timer);
	};
	// Appelé aussitôt avec l'état de départ, puis à chaque entrée ou sortie de l'écran.
	const observer = new IntersectionObserver(([entry]) => {
		stop();
		if (entry.isIntersecting) id = requestAnimationFrame(tick);
	});
	observer.observe(element);
	return () => {
		stop();
		observer.disconnect();
	};
}
