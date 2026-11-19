<script>
	/**
	 * La roue crantée d'une carte et son panneau d'options (celui de l'hyperviseur, mis en commun) : elle
	 * apparaît au survol de la carte, au clavier et menu ouvert ; au doigt, elle reste visible. Le panneau
	 * reprend celui des réglages de l'en-tête (`cw-settings`), réduit à la carte. Le Panel de la carte porte
	 * la classe `cw-options-card`, qui commande l'apparition de la roue.
	 * @type {{
	 *   id: string,
	 *   foot: string,
	 *   children: import('svelte').Snippet
	 * }}
	 */
	let { id, foot, children } = $props();

	/** @type {HTMLElement | undefined} */
	let gear = $state();
	/** @type {HTMLElement | undefined} */
	let menu = $state();

	/** Sous la roue, sans sortir de l'écran : le panneau vit hors du découpage de la carte. */
	function place() {
		if (!gear || !menu) return;
		const box = gear.getBoundingClientRect();
		const room = document.documentElement.clientWidth - menu.offsetWidth - 8;
		menu.style.top = `${Math.max(8, Math.min(box.bottom + 6, innerHeight - menu.offsetHeight - 8))}px`;
		menu.style.left = `${Math.max(8, Math.min(box.left, room))}px`;
	}
</script>

<button
	bind:this={gear}
	type="button"
	class="gear cw-card-action"
	popovertarget={id}
	title="Options de la carte"
	aria-label="Options de la carte"
>
	<svg viewBox="0 0 24 24" aria-hidden="true">
		<circle cx="12" cy="12" r="3" />
		<path
			d="M12 2.5l1.6 2.6 3-.8.8 3 2.6 1.6-1.4 2.7 1.4 2.7-2.6 1.6-.8 3-3-.8L12 21.5l-1.6-2.6-3 .8-.8-3-2.6-1.6 1.4-2.7-1.4-2.7 2.6-1.6.8-3 3 .8z"
		/>
	</svg>
</button>
<div
	bind:this={menu}
	{id}
	popover
	role="dialog"
	class="cw-panel cw-menu cw-settings options-panel"
	aria-label="Options de la carte"
	onbeforetoggle={place}
	ontoggle={place}
>
	<div class="panel-head flex items-center justify-between gap-3">
		<h2 class="cw-tag">OPTIONS</h2>
		<button
			type="button"
			class="close font-mono text-data"
			popovertarget={id}
			popovertargetaction="hide">FERMER</button
		>
	</div>
	<div class="options-body">
		{@render children()}
		<p class="foot m-0 font-mono text-micro leading-snug text-label" role="status">{foot}</p>
	</div>
</div>

<style>
	/* Sans fondu : une opacité qui glisse à côté de l'étiquette en biais la faisait repeindre en rectangle. */
	.gear {
		display: grid;
		place-items: center;
		min-width: var(--hit);
		padding: 0;
		visibility: hidden;
	}
	.gear svg {
		width: var(--icon);
		height: var(--icon);
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linejoin: round;
	}
	:global(.cw-options-card:hover) .gear,
	:global(.cw-options-card:focus-within) .gear,
	:global(.cw-options-card:has(:popover-open)) .gear {
		visibility: visible;
	}
	@media (hover: none) {
		.gear {
			visibility: visible;
		}
	}
	.options-panel {
		position: fixed;
		inset: auto;
		width: min(26rem, calc(100vw - 1rem));
		margin: 0;
		border: 0;
	}
	.options-body {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
		padding-top: 0.9rem;
	}
	.foot {
		padding-top: 0.6rem;
		border-top: 1px solid var(--color-line);
	}
</style>
