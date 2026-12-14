<script>
	import { t } from '#lib/i18n/t.js';
	import { placeMenu } from '#lib/ui/place-menu.js';
	/**
	 * La liste des sources qu'une carte peut lire, ouverte depuis le nom de sa source dans l'étiquette.
	 * Le déclencheur reste dans l'étiquette (voir Panel) ; la liste s'ouvre en dessous, par-dessus tout.
	 * @type {{
	 *   id: string,
	 *   anchor: HTMLElement | undefined,
	 *   picker: import('./panel-context.js').SourcePicker,
	 *   current: string
	 * }}
	 */
	let { id, anchor, picker, current } = $props();

	/** @type {HTMLElement | undefined} */
	let menu = $state();

	function place() {
		if (anchor && menu) placeMenu(anchor, menu);
	}

	/** @param {string} name */
	function choose(name) {
		menu?.hidePopover();
		if (name.toUpperCase() !== current.toUpperCase()) picker.choose(name);
	}
</script>

<div
	bind:this={menu}
	{id}
	popover
	class="menu cw-menu"
	role="group"
	aria-label={t('Source de la carte')}
	onbeforetoggle={place}
	ontoggle={place}
>
	<p class="head cw-label">{picker.selected ? t('Sources') : t('Source')}</p>
	{#each picker.choices as choice (choice.name)}
		{@const checked = picker.selected?.includes(choice.name) ?? false}
		{#if picker.selected}
			<!-- Plusieurs sources : chaque case s'écrit aussitôt ; la dernière ne se décoche pas. -->
			<label class="cw-card-action check">
				<input
					type="checkbox"
					{checked}
					disabled={picker.busy || (checked && picker.selected.length === 1)}
					onchange={() => picker.choose(choice.name)}
				/>
				<span
					>{choice.name}{#if choice.kind !== choice.name}<span class="kind">
							· {choice.kind}</span
						>{/if}</span
				>
			</label>
		{:else}
			<button
				type="button"
				class="cw-card-action"
				aria-pressed={choice.name.toUpperCase() === current.toUpperCase()}
				disabled={picker.busy}
				onclick={() => choose(choice.name)}
			>
				{choice.name}{#if choice.kind !== choice.name}<span class="kind">
						· {choice.kind}</span
					>{/if}
			</button>
		{/if}
	{/each}
</div>

<style>
	.menu {
		position: fixed;
		inset: auto;
		min-width: 11rem;
		max-width: calc(100vw - 1rem);
		margin: 0;
		padding: 0.3rem;
		overflow: visible;
		border: 1px solid var(--acc);
		background: #08080c;
		color: var(--color-ink);
		box-shadow: var(
			--no-glow,
			0 0 calc(0.8rem * var(--glow))
				color-mix(in srgb, var(--acc) min(100%, 30% * var(--glow)), transparent)
		);
	}
	.menu:popover-open {
		display: flex;
		flex-direction: column;
	}
	.menu:not(:popover-open) {
		display: none;
	}
	.head {
		margin: 0.15rem 0.5rem 0.3rem;
	}
	/* Un nom de source peut être long : il revient à la ligne plutôt que d'être coupé. */
	.menu :global(.cw-card-action) {
		text-align: left;
		white-space: normal;
		overflow-wrap: anywhere;
	}
	.menu :global(.cw-card-action[aria-pressed='true']) {
		box-shadow: inset 2px 0 0 var(--acc);
		color: #fff;
		font-weight: 700;
	}
	.kind {
		color: var(--color-label);
		font-weight: 400;
	}
	.check {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		cursor: pointer;
	}
	.check input {
		accent-color: var(--acc);
		flex: none;
	}
</style>
