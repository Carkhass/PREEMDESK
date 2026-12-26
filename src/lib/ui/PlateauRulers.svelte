<script>
	/**
	 * Les règles du plateau en mode édition, une sur chaque bord, graduées en cases : 0 au milieu, un trait
	 * par case, un plus long et son nombre toutes les 5. Posées dans la marge, elles ne se touchent pas.
	 * @type {{ cols: number, rows: number }}
	 */
	let { cols, rows } = $props();

	/** @param {number} count */
	const ticks = (count) => {
		const middle = Math.floor(count / 2);
		return Array.from({ length: count + 1 }, (_, i) => ({ i, value: i - middle }));
	};
	const across = $derived(ticks(cols));
	const down = $derived(ticks(rows));
</script>

{#snippet ruler(
	/** @type {'top' | 'bottom' | 'left' | 'right'} */ side,
	/** @type {number} */ count
)}
	<div class="ruler font-mono {side}" style="--n:{count}" aria-hidden="true">
		{#each side === 'top' || side === 'bottom' ? across : down as { i, value } (i)}
			<span
				class="tick"
				class:five={value % 5 === 0}
				class:zero={value === 0}
				class:edge-start={i === 0}
				class:edge-end={i === count}
				style="--i:{i}"
			>
				{#if value % 5 === 0}<b>{value}</b>{/if}
			</span>
		{/each}
	</div>
{/snippet}

{@render ruler('top', cols)}
{@render ruler('bottom', cols)}
{@render ruler('left', rows)}
{@render ruler('right', rows)}

<style>
	.ruler {
		--size: 0.95rem;
		position: absolute;
		z-index: 5;
		background: rgb(0 0 0 / 0.6);
		color: var(--color-bright);
		font-size: 0.55rem;
		line-height: 1;
		pointer-events: none;
	}
	.top,
	.bottom {
		left: 0;
		right: 0;
		height: var(--size);
	}
	.top {
		bottom: 100%;
	}
	.bottom {
		top: 100%;
	}
	.left,
	.right {
		top: 0;
		bottom: 0;
		width: var(--size);
	}
	.left {
		right: 100%;
	}
	.right {
		left: 100%;
	}
	.tick {
		/* Le trait d'une case tombe au milieu de l'espace entre deux pistes ; les bords, sur le plateau. */
		--at: clamp(
			0%,
			calc(var(--i) * (100% + var(--gap, 1rem)) / var(--n) - var(--gap, 1rem) / 2),
			100%
		);
		position: absolute;
		background: rgb(255 255 255 / 0.55);
	}
	.tick.five {
		background: #fff;
	}
	.tick.zero {
		background: var(--acc);
		color: var(--acc);
	}
	/* Les traits partent du plateau vers l'extérieur. */
	.top .tick,
	.bottom .tick {
		left: var(--at);
		width: 1px;
		height: 0.25rem;
	}
	.top .tick {
		bottom: 0;
	}
	.bottom .tick {
		top: 0;
	}
	.top .tick.five,
	.bottom .tick.five {
		height: 0.45rem;
	}
	.left .tick,
	.right .tick {
		top: var(--at);
		width: 0.25rem;
		height: 1px;
	}
	.left .tick {
		right: 0;
	}
	.right .tick {
		left: 0;
	}
	.left .tick.five,
	.right .tick.five {
		width: 0.45rem;
	}
	b {
		position: absolute;
		font-weight: 400;
		white-space: nowrap;
	}
	.top b {
		bottom: 0.5rem;
		transform: translateX(-50%);
	}
	.bottom b {
		top: 0.5rem;
		transform: translateX(-50%);
	}
	.left b {
		right: 0.5rem;
		transform: translateY(-50%);
	}
	.right b {
		left: 0.5rem;
		transform: translateY(-50%);
	}
	.top .edge-start b,
	.bottom .edge-start b {
		transform: none;
	}
	.top .edge-end b,
	.bottom .edge-end b {
		transform: translateX(-100%);
	}
	.left .edge-start b,
	.right .edge-start b {
		transform: none;
	}
	.left .edge-end b,
	.right .edge-end b {
		transform: translateY(-100%);
	}
</style>
