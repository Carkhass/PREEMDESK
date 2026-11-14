<script>
	/**
	 * Sur téléphone, l'étiquette d'une carte devient le sélecteur de ses vues : « RESSOURCES ▾ » ouvre la
	 * liste des onglets, « FLUX // ACCÈS ▾ » celle des vues du flux. Aucune ligne de plus dans la carte.
	 * À afficher dans un `.views-phone`, à côté de la chaîne d'onglets rangée dans un `.views-wide`.
	 * @type {{
	 *   id: string,
	 *   label: string,
	 *   title: string,
	 *   views: { id: string, label: string }[],
	 *   current: string,
	 *   onselect: (id: string) => void,
	 *   tagColor?: string,
	 *   extra?: { label: string, title: string, onclick: (anchor: HTMLElement) => void }
	 * }}
	 */
	let { id, label, title, views, current, onselect, tagColor, extra } = $props();

	/** @type {HTMLElement | undefined} */
	let button = $state();
	/** @type {HTMLElement | undefined} */
	let menu = $state();

	function place() {
		if (!button || !menu) return;
		const box = button.getBoundingClientRect();
		const room = document.documentElement.clientWidth - menu.offsetWidth - 8;
		menu.style.top = `${box.bottom + 2}px`;
		menu.style.left = `${Math.max(8, Math.min(box.left, room))}px`;
	}

	/** @param {string} view */
	function choose(view) {
		menu?.hidePopover();
		onselect(view);
	}
</script>

<button
	bind:this={button}
	type="button"
	class="trigger"
	popovertarget={id}
	aria-label="{title} : {label}"
>
	<span class="cw-tag" style={tagColor ? `--tag-bg:${tagColor}` : undefined}>{label} ▾</span>
</button>
<div
	bind:this={menu}
	{id}
	popover
	class="menu cw-menu"
	role="group"
	aria-label={title}
	onbeforetoggle={place}
	ontoggle={place}
>
	{#each views as view (view.id)}
		<button
			type="button"
			class="cw-card-action"
			aria-pressed={view.id === current}
			onclick={() => choose(view.id)}>{view.label}</button
		>
	{/each}
	{#if extra}
		<button
			type="button"
			class="cw-card-action extra"
			aria-label={extra.title}
			onclick={() => {
				menu?.hidePopover();
				// Le menu se ferme : ce qui s'ouvre ensuite se place sous l'étiquette.
				if (button) extra.onclick(button);
			}}>{extra.label}</button
		>
	{/if}
</div>

<style>
	/* La cible fait 44 px ; seule l'étiquette, plus basse, se voit. */
	.trigger {
		display: inline-flex;
		align-items: center;
		min-height: var(--hit);
		padding: 0;
		background: none;
	}
	.trigger:focus-visible {
		outline: 2px solid var(--sec);
		outline-offset: -2px;
	}
	.menu {
		position: fixed;
		inset: auto;
		min-width: 12rem;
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
	.menu {
		flex-direction: column;
	}
	.menu:popover-open {
		display: flex;
	}
	.menu:not(:popover-open) {
		display: none;
	}
	/* La vue affichée se repère d'un coup d'œil dans la liste. */
	.menu :global(.cw-card-action[aria-pressed='true']) {
		box-shadow: inset 2px 0 0 var(--acc);
		color: #fff;
		font-weight: 700;
	}
	.extra {
		margin-top: 0.2rem;
		border-top: 1px solid var(--color-line);
	}
</style>
