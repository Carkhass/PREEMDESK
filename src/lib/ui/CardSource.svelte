<script>
	import { setContext } from 'svelte';
	import { CARD_SOURCE } from './panel-context.js';

	/**
	 * Donne à la carte qu'il entoure le choix de sa source : son étiquette devient un menu.
	 * @type {{ picker: import('./panel-context.js').SourcePicker | null, children: import('svelte').Snippet }}
	 */
	let { picker, children } = $props();
	setContext(CARD_SOURCE, {
		get picker() {
			return picker;
		}
	});
</script>

{@render children()}
