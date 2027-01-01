/** Les bornes de la taille, en rem. */
const MIN_REM = 0.7;
const STEPS = 7;
/** Assez pour une boîte qui hésite entre quelques tailles, sans garder chaque pas d'un redimensionnement. */
const MAX_STATES = 8;

/**
 * Les résultats déjà calculés pour le contenu en place, par boîte et taille racine. Par bloc, pas par attache : un
 * relevé aux mêmes données refait l'attache.
 * @type {WeakMap<HTMLElement, { content: string, states: Map<string, { fontSize: string, overflowY: string }> }>}
 */
const fitted = new WeakMap();

/**
 * Donne à un bloc la plus grande taille de texte où son contenu tient (tout y est en `em`), pour qu'un texte de
 * longueur quelconque remplisse sa carte. Refait quand la boîte, l'échelle ou le texte change, et seulement là : une
 * carte qui redevient visible prévient aussi le ResizeObserver, et chaque essai force une mise en page.
 * @param {string} key Ce qui change le contenu : le texte affiché.
 * @param {number} [maxRem]
 * @returns {import('svelte/attachments').Attachment<HTMLElement>}
 */
export const fitText =
	(key, maxRem = 3) =>
	(node) => {
		const fit = () => {
			if (node.clientHeight < 16 || node.clientWidth < 16) return;
			const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
			// `offset*` : la barre de défilement du texte trop long n'y compte pas.
			const state = `${node.offsetWidth}|${node.offsetHeight}|${rem}`;
			const content = `${maxRem}|${key}`;
			let memo = fitted.get(node);
			if (memo?.content !== content) fitted.set(node, (memo = { content, states: new Map() }));
			const { states } = memo;
			const known = states.get(state);
			if (known) {
				Object.assign(node.style, known);
				return;
			}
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
			if (states.size >= MAX_STATES) states.delete([...states.keys()][0]);
			states.set(state, { fontSize: node.style.fontSize, overflowY: node.style.overflowY });
		};
		fit();
		// La boîte ne dépend pas de son texte (`min-height: 0`) : la mesurer ne la fait pas bouger.
		const observer = new ResizeObserver(fit);
		observer.observe(node);
		// Après `fit` : c'est sa mise en page qui demande les polices.
		if (document.fonts?.status === 'loading')
			document.fonts.ready.then(() => {
				fitted.delete(node);
				fit();
			});
		return () => observer.disconnect();
	};
