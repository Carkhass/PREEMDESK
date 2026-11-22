<script>
	/**
	 * Une bande de disponibilité : une barre par tranche, à son pire état. Vert : en marche ; orange :
	 * dégradé ; rouge : en panne ; gris hachuré : maintenance ; gris sombre : Preemdesk ne regardait pas.
	 * @type {{ bars: ({ down: number, warn: number, maint: number } | null)[], label: string }}
	 */
	let { bars, label } = $props();

	/** @param {{ down: number, warn: number, maint: number } | null} bar */
	const stateOf = (bar) =>
		!bar ? 'none' : bar.down > 0 ? 'down' : bar.warn > 0 ? 'warn' : bar.maint > 0 ? 'maint' : 'up';
</script>

<div class="bars" role="img" aria-label={label}>
	{#each bars as bar, i (i)}
		<span class="bar {stateOf(bar)}"></span>
	{/each}
</div>

<style>
	.bars {
		display: flex;
		gap: 1px;
		height: 100%;
		min-height: 0.9rem;
	}
	.bar {
		flex: 1;
		min-width: 1px;
		background: var(--color-green);
		opacity: 0.7;
	}
	.bar.warn {
		background: var(--color-warn);
		opacity: 1;
	}
	.bar.down {
		background: var(--color-red);
		opacity: 1;
	}
	.bar.maint {
		background: repeating-linear-gradient(135deg, var(--color-label) 0 2px, transparent 2px 4px);
		opacity: 0.8;
	}
	.bar.none {
		background: var(--color-label);
		opacity: 0.18;
	}
</style>
