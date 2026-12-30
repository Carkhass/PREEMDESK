<script>
	import { setContext } from 'svelte';
	import { CARD_SOURCE } from './panel-context.js';

	/**
	 * Donne à la carte qu'il entoure le choix de sa source, l'adresse qu'ouvre son titre, et ENVOYER À L'IA de sa roue
	 * crantée quand l'assistant sait lire ses données.
	 * @type {{
	 *   picker: import('./panel-context.js').SourcePicker | null,
	 *   link?: { href: string, name: string } | null,
	 *   name?: string | null,
	 *   severity?: import('#lib/sources/common.js').Severity | null,
	 *   rhythm?: import('./panel-context.js').CardRhythm | null,
	 *   talk?: (() => void) | null,
	 *   children: import('svelte').Snippet
	 * }}
	 */
	let {
		picker,
		link = null,
		name = null,
		severity = null,
		rhythm = null,
		talk = null,
		children
	} = $props();
	setContext(CARD_SOURCE, {
		get picker() {
			return picker;
		},
		get link() {
			return link;
		},
		// La source que lit une carte à source unique : son titre la garde quand les données manquent.
		get name() {
			return name;
		},
		get severity() {
			return severity;
		},
		get rhythm() {
			return rhythm;
		},
		get talk() {
			return talk;
		}
	});
</script>

{@render children()}
