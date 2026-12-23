/** Les bornes de la taille, en rem. */
const MIN_REM = 0.7;
const STEPS = 7;

/**
 * Donne à un bloc la plus grande taille de texte où son contenu tient (tout y est en `em`), pour qu'un texte de
 * longueur quelconque remplisse sa carte. Refait quand la boîte ou le texte change.
 * @param {string} key Ce qui change le contenu : le texte affiché.
 * @param {number} [maxRem]
 * @returns {import('svelte/attachments').Attachment<HTMLElement>}
 */
export const fitText =
	(key, maxRem = 3) =>
	(node) => {
		void key;
		const fit = () => {
			if (node.clientHeight < 16 || node.clientWidth < 16) return;
			const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
			// Une barre de défilement prendrait de la largeur pendant la mesure.
			node.style.overflowY = 'hidden';
			let [low, high] = [MIN_REM * rem, maxRem * rem];
			// Dichotomie : sept essais, au quart de pixel près ou presque.
			for (let i = 0; i < STEPS; i++) {
				const size = (low + high) / 2;
				node.style.fontSize = `${size}px`;
				if (node.scrollHeight <= node.clientHeight && node.scrollWidth <= node.clientWidth)
					low = size;
				else high = size;
			}
			node.style.fontSize = `${low}px`;
			// Trop long même au plus petit : il défile, il n'est jamais coupé.
			if (node.scrollHeight > node.clientHeight + 1) node.style.overflowY = 'auto';
		};
		fit();
		// La boîte ne dépend pas de son texte (`min-height: 0`) : la mesurer ne la fait pas bouger.
		const observer = new ResizeObserver(fit);
		observer.observe(node);
		document.fonts?.ready.then(fit);
		return () => observer.disconnect();
	};
