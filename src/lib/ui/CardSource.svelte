<script>
	import { setContext } from 'svelte';
	import { CARD_SOURCE } from './panel-context.js';

	/**
	 * Donne à la carte qu'il entoure le choix de sa source, et l'adresse qu'ouvre son titre.
	 * @type {{
	 *   picker: import('./panel-context.js').SourcePicker | null,
	 *   link?: { href: string, name: string } | null,
	 *   rhythm?: import('./panel-context.js').CardRhythm | null,
	 *   children: import('svelte').Snippet
	 * }}
	 */
	let { picker, link = null, rhythm = null, children } = $props();
	setContext(CARD_SOURCE, {
		get picker() {
			return picker;
		},
		get link() {
			return link;
		},
		get rhythm() {
			return rhythm;
		}
	});
</script>

{@render children()}
