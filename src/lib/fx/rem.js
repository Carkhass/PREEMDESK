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
			const observer = new MutationObserver(clear);
			observer.observe(document.documentElement, {
				attributes: true,
				attributeFilter: ['style', 'class']
			});
			// Le réglage d'échelle remplace une règle `:root` dans <head> : ni `<html>` ni la fenêtre ne changent.
			observer.observe(document.head, { childList: true });
		}
	}
	return size || 16;
}
