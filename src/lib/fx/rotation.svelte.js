/**
 * Fait tourner une liste : la suivante toutes les `ms`, sauf page cachée ou carte qu'on lit (`held`). Un choix à la
 * main relance le compte. À appeler à la création d'un composant.
 * @param {() => number} length
 * @param {number} ms
 */
export function createRotation(length, ms) {
	let at = $state(0);
	let held = $state(false);
	$effect(() => {
		void at;
		if (held || length() < 2) return;
		const timer = setInterval(() => {
			if (!document.hidden) at = (at + 1) % length();
		}, ms);
		return () => clearInterval(timer);
	});
	return {
		/** La liste peut raccourcir d'un relevé à l'autre. */
		get at() {
			return length() ? at % length() : 0;
		},
		/** @param {number} index */
		go(index) {
			const n = length();
			if (n) at = ((index % n) + n) % n;
		},
		/** @param {boolean} value */
		hold(value) {
			held = value;
		}
	};
}
