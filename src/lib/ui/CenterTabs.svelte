<script>
	import { applyAppearance } from '#lib/theme/apply.js';

	/** @type {{ appearance: import('#lib/theme/appearance.js').Appearance }} */
	let { appearance } = $props();

	const VIEWS = [
		{ id: 'traffic', label: 'TRAFIC' },
		{ id: 'flow', label: 'FLUX' },
		{ id: 'diagram', label: 'DIAGRAMME' }
	];

	/**
	 * Changer de vue recrée la carte, et ces boutons avec : le focus clavier suit le nouveau.
	 * @param {string} id
	 */
	async function select(id) {
		await applyAppearance(appearance, 'center', id);
		/** @type {HTMLElement | null} */ (document.querySelector(`[data-view="${id}"]`))?.focus();
	}
</script>

<div class="flex flex-wrap" role="group" aria-label="Bloc central">
	{#each VIEWS as view (view.id)}
		<button
			type="button"
			class="cw-card-action"
			aria-pressed={appearance.center === view.id}
			data-view={view.id}
			onclick={() => select(view.id)}>{view.label}</button
		>
	{/each}
</div>
