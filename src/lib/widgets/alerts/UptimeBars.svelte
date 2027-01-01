<script>
	import { barState } from './history-format.js';

	/**
	 * Une bande de disponibilité : une barre par tranche, à son pire état. Vert : en marche ; orange :
	 * dégradé ; rouge : en panne ; gris hachuré : maintenance ; gris sombre : Preemdesk ne regardait pas.
	 * Les barres voisines du même état ne font qu'un élément : un par barre, 3 000 éléments pesaient sur toute la page.
	 * @type {{ bars: ({ down: number, warn: number, maint: number } | null)[], label: string }}
	 */
	let { bars, label } = $props();

	const runs = $derived.by(() => {
		/** @type {{ state: string, count: number }[]} */
		const list = [];
		for (const bar of bars) {
			const state = barState(bar);
			const last = list[list.length - 1];
			if (last?.state === state) last.count += 1;
			else list.push({ state, count: 1 });
		}
		return list;
	});
</script>

<div class="bars" role="img" aria-label={label} style:--count={bars.length}>
	{#each runs as run, i (i)}
		<span class="bar {run.state}" style:flex-grow={run.count}></span>
	{/each}
</div>

<style>
	.bars {
		display: flex;
		/* Un pixel entre deux barres, moins quand la bande est étroite : sinon les écarts prennent toute la place. */
		mask-image: repeating-linear-gradient(
			90deg,
			#000 0 calc(100% / var(--count) - min(1px, 0.25%)),
			transparent 0 calc(100% / var(--count))
		);
		height: 100%;
		min-height: 0.9rem;
	}
	.bar {
		flex: 1;
		min-width: 0;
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
