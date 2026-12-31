let size = 0;
let watching = false;

/**
 * La taille racine en pixels, mise en cache jusqu'au prochain redimensionnement ou changement
 * d'échelle sur `<html>` : évite de forcer une mise en page pendant un changement de desk.
 */
export function rootRem() {
	if (!size && typeof document !== 'undefined') {
		size = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
		if (!watching && typeof window !== 'undefined') {
			watching = true;
			const clear = () => {
				size = 0;
			};
			window.addEventListener('resize', clear, { passive: true });
			new MutationObserver(clear).observe(document.documentElement, {
				attributes: true,
				attributeFilter: ['style', 'class']
			});
		}
	}
	return size || 16;
}
