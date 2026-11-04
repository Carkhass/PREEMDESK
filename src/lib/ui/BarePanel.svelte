<script>
	import { setContext } from 'svelte';
	import { BARE_PANEL } from './panel-context.js';

	/**
	 * Les cartes à l'intérieur perdent leur étiquette : un onglet tient lieu de titre, et la rangée
	 * d'onglets prend sa place dans la carte.
	 * @type {{ strip?: import('svelte').Snippet, children: import('svelte').Snippet }}
	 */
	let { strip, children } = $props();
	setContext(BARE_PANEL, {
		get strip() {
			return strip;
		}
	});
</script>

{@render children()}
