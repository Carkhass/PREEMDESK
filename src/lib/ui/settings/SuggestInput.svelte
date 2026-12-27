<script>
	import CardMenu from '#lib/ui/CardMenu.svelte';

	/**
	 * Un champ libre avec ses propositions, dans le menu habituel de Preemdesk (celui de « 24 H ▾ ») plutôt
	 * que la liste du navigateur, qui ne suit pas le thème : on tape ce qu'on veut, ou on choisit d'un clic.
	 * @type {{
	 *   id: string,
	 *   value: string,
	 *   options: string[],
	 *   title: string,
	 *   wrong?: boolean,
	 *   placeholder?: string
	 * }}
	 */
	let { id, value = $bindable(), options, title, wrong = false, placeholder } = $props();

	/** @param {MouseEvent} event @param {string} option */
	function pick(event, option) {
		value = option;
		/** @type {HTMLElement | null} */ (
			/** @type {HTMLElement} */ (event.currentTarget).closest('[popover]')
		)?.hidePopover();
	}
	/** @param {FocusEvent | MouseEvent} event */
	function openSuggestions(event) {
		const pop = /** @type {HTMLElement | null} */ (
			/** @type {HTMLElement} */ (event.currentTarget).parentElement?.querySelector('[popover]')
		);
		if (pop && !pop.matches(':popover-open')) {
			try {
				pop.showPopover();
			} catch {
				// Indisponible hors DOM.
			}
		}
	}
</script>

<span class="suggest">
	<input
		class="input font-mono"
		class:wrong
		type="text"
		{placeholder}
		aria-invalid={wrong}
		bind:value
		onfocus={openSuggestions}
		onclick={openSuggestions}
	/>
	{#if options.length}
		<CardMenu {id} label="" {title}>
			{#snippet trigger()}<span class="arrow" aria-hidden="true">▾</span>{/snippet}
			{#each [...new Set(options)] as option (option)}
				<button
					type="button"
					class="cw-card-action text-left"
					aria-pressed={option === value}
					onclick={(event) => pick(event, option)}>{option}</button
				>
			{/each}
		</CardMenu>
	{/if}
</span>

<style>
	.suggest {
		display: flex;
		min-width: 0;
	}
	/* Les mêmes que les autres champs des réglages. */
	.input {
		flex: 1;
		min-width: 0;
		min-height: var(--hit);
		padding: 0 0.6rem;
		border: 1px solid var(--color-line);
		background: #000;
		color: var(--color-bright);
		font-size: 0.82rem;
	}
	.input::placeholder {
		color: var(--color-label);
	}
	.input:focus-visible {
		border-color: var(--acc);
		outline: 1px solid var(--acc);
	}
	.input.wrong {
		border-color: var(--color-red);
	}
	/* Le bouton ▾ colle au champ, à sa hauteur : une cible d'au moins 44 px. */
	.suggest :global(.trigger) {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: var(--hit);
		border: 1px solid var(--color-line);
		border-left: 0;
		background: #000;
		color: var(--color-label);
	}
	.suggest :global(.trigger:hover),
	.suggest :global(.trigger:focus-visible) {
		color: var(--acc);
	}
</style>
