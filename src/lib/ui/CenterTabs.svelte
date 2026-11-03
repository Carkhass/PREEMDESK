<script>
	import { applyAppearance } from '#lib/theme/apply.js';

	/** @type {{ appearance: import('#lib/theme/appearance.js').Appearance }} */
	let { appearance } = $props();

	const VIEWS = [
		{ id: 'traffic', label: 'TRAFIC' },
		{ id: 'flow', label: 'FLUX' },
		{ id: 'diagram', label: 'DIAGRAMME' },
		{ id: 'services-xl', label: 'SERVICES XL' }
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

<div class="views flex flex-wrap" role="group" aria-label="Bloc central">
	{#each VIEWS as view (view.id)}
		<button
			type="button"
			class="view"
			aria-pressed={appearance.center === view.id}
			data-view={view.id}
			onclick={() => select(view.id)}>{view.label}</button
		>
	{/each}
</div>

<style>
	/* Cible de 44 px, mais la rangée déborde sur la marge de la carte : le contenu garde sa place. */
	.views {
		margin-block: -0.5rem;
	}
	.view {
		min-height: var(--hit);
		padding: 0 0.6rem;
		font-family: var(--font-mono);
		font-size: 0.68rem;
		letter-spacing: 0.12em;
		color: var(--color-label);
	}
	.view:hover {
		color: #fff;
	}
	/* Filet plutôt qu'aplat : l'étiquette voisine reste le titre de la carte. */
	.view[aria-pressed='true'] {
		color: var(--acc);
		font-weight: 700;
		box-shadow: inset 0 -2px 0 var(--acc);
	}
</style>
