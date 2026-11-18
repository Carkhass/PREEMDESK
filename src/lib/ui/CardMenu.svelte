<script>
	/**
	 * Menu d'une carte, à réutiliser pour tout nouveau réglage : il porte le glitch d'ouverture commun
	 * et s'affiche au premier plan, hors du découpage de la carte.
	 * @type {{
	 *   id: string,
	 *   label: string,
	 *   title: string,
	 *   children: import('svelte').Snippet,
	 *   trigger?: import('svelte').Snippet,
	 *   onopen?: () => void
	 * }}
	 * `trigger` : le contenu du bouton à la place de « label ▾ », sans son allure de commande.
	 */
	let { id, label, title, children, trigger, onopen } = $props();

	/** @type {HTMLElement | undefined} */
	let button = $state();
	/** @type {HTMLElement | undefined} */
	let menu = $state();

	// Un contenu qui arrive après l'ouverture (une liste lue au serveur) change sa hauteur : il se replace.
	$effect(() => {
		if (!menu) return;
		const observer = new ResizeObserver(place);
		observer.observe(menu);
		return () => observer.disconnect();
	});

	function place() {
		if (!button || !menu) return;
		const box = button.getBoundingClientRect();
		const room = document.documentElement.clientWidth - menu.offsetWidth - 8;
		// Près du bas de l'écran, le menu remonte plutôt que de sortir de la page.
		const floor = innerHeight - menu.offsetHeight - 8;
		menu.style.top = `${Math.max(8, Math.min(box.bottom + 4, floor))}px`;
		menu.style.left = `${Math.max(8, Math.min(box.left, room))}px`;
	}
</script>

<button
	bind:this={button}
	type="button"
	class={trigger ? 'trigger' : 'cw-card-action'}
	data-active
	popovertarget={id}
	aria-label={title}
	>{#if trigger}{@render trigger()}{:else}{label} ▾{/if}</button
>
<div
	bind:this={menu}
	{id}
	popover
	class="menu cw-menu"
	role="group"
	aria-label={title}
	onbeforetoggle={place}
	ontoggle={(event) => {
		place();
		if (event.newState === 'open') onopen?.();
	}}
>
	{@render children()}
</div>

<style>
	.trigger {
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.menu {
		position: fixed;
		inset: auto;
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
	/* Le sens reste défini à la fermeture : l'animation doit garder une liste verticale. */
	.menu {
		flex-direction: column;
	}
	.menu:popover-open {
		display: flex;
	}
	.menu:not(:popover-open) {
		display: none;
	}
	/* Dans un en-tête, ces boutons débordent sur la marge ; dans une liste, ils se chevaucheraient. */
	.menu :global(.cw-card-action) {
		margin-block: 0;
	}
</style>
