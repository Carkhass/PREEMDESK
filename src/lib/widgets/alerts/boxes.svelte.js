/**
 * La capture de chaque alerte en cours, relue toutes les 30 s tant qu'il y en a : de quoi montrer son bouton
 * BOÎTE NOIRE. De l'extérieur, la route est fermée : aucun bouton.
 * @param {() => boolean} active
 */
export function watchBoxes(active) {
	/** @type {Record<string, string>} */
	let latest = $state({});
	$effect(() => {
		if (!active()) return;
		const controller = new AbortController();
		const load = () =>
			fetch('/api/blackbox', { signal: controller.signal })
				.then((response) => (response.ok ? response.json() : null))
				.then((value) => {
					if (value) latest = value.latest;
				})
				.catch(() => {});
		load();
		const timer = setInterval(load, 30_000);
		return () => {
			controller.abort();
			clearInterval(timer);
		};
	});
	return {
		get latest() {
			return latest;
		}
	};
}
