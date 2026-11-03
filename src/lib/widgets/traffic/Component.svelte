<script>
	import { percent, polylinePoints } from '#lib/format.js';
	import Panel from '#lib/ui/Panel.svelte';
	import { findPeaks, peakLabels } from './peaks.js';

	/**
	 * @type {{
	 *   data: any,
	 *   status: 'ok' | 'warn' | 'down' | 'loading',
	 *   tabs?: import('svelte').Snippet
	 * }}
	 */
	let { data, status, tabs } = $props();

	const WIDTH = 470;
	const GRID = `M0 25H${WIDTH}M0 50H${WIDTH}M0 75H${WIDTH}M117 0V100M235 0V100M352 0V100`;

	const ram = $derived(data ? polylinePoints(data.ram, WIDTH) : '');
	const labels = $derived(
		data
			? peakLabels([
					{ values: data.io, color: 'var(--color-pink)' },
					{ values: data.cpu, color: 'var(--acc)' },
					{ values: data.ram, color: 'var(--sec)' }
				])
			: []
	);
	const topPeak = $derived.by(() => {
		if (!data) return null;
		const [peak] = findPeaks(data.io);
		if (!peak) return null;
		const hours = Math.round(((data.io.length - 1 - peak.index) / (data.io.length - 1)) * 24);
		return { value: peak.value, hours };
	});
</script>

<Panel tag="TRAFIC // 24 H" {status} hasData={!!data} {tabs}>
	{#snippet aside()}
		<span class="flex flex-wrap gap-x-3 font-mono text-[.72rem]">
			<span class="legend text-acc">cpu</span>
			<span class="legend text-sec">ram</span>
			<span class="legend text-pink">pression i/o</span>
		</span>
	{/snippet}

	<div class="chart">
		<svg viewBox="0 0 {WIDTH} 100" preserveAspectRatio="none" aria-hidden="true">
			<path d={GRID} stroke="var(--color-line-soft)" vector-effect="non-scaling-stroke" />
			<polygon points="0,100 {ram} {WIDTH},100" fill="var(--sec)" fill-opacity=".08" />
			<polyline
				points={ram}
				fill="none"
				stroke="var(--sec)"
				stroke-width="1.5"
				vector-effect="non-scaling-stroke"
			/>
			<polyline
				points={polylinePoints(data.cpu, WIDTH)}
				fill="none"
				stroke="var(--acc)"
				stroke-width="1.5"
				vector-effect="non-scaling-stroke"
			/>
			<polyline
				points={polylinePoints(data.io, WIDTH)}
				fill="none"
				stroke="var(--color-pink)"
				stroke-width="1.5"
				vector-effect="non-scaling-stroke"
			/>
		</svg>
		<div class="plot">
			{#each labels as label (label.key)}
				<span class="dot" style="left:{label.x}%;top:{label.y}%;--c:{label.color}"></span>
				<span
					class="peak font-mono"
					class:below={label.y < 18}
					style="left:{Math.min(97, Math.max(3, label.x))}%;top:{label.y}%;color:{label.color}"
					>{percent(label.value)}</span
				>
			{/each}
		</div>
		<div class="playhead"></div>
		<div class="axis font-mono text-micro text-label">
			<span>-24h</span><span>-18h</span><span>-12h</span><span>-6h</span>
			<span class="text-acc">now</span>
		</div>
	</div>

	<div class="flex items-center justify-between gap-3 font-mono text-[.7rem] text-label">
		{#if topPeak}
			<span
				>pic i/o <span class="text-pink">{percent(topPeak.value)}</span>
				il y a {topPeak.hours} h</span
			>
		{:else}
			<span>aucun pic i/o</span>
		{/if}
		<span>{data.note}</span>
	</div>
</Panel>

<style>
	.legend {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
	}
	.legend::before {
		content: '';
		width: 0.9rem;
		height: 2px;
		background: currentColor;
	}
	.chart {
		position: relative;
		flex: 1;
		min-height: 4rem;
		container-type: size;
	}
	svg {
		position: absolute;
		inset: 0 0 1.4rem;
		width: 100%;
		height: calc(100% - 1.4rem);
	}
	.plot {
		position: absolute;
		inset: 0 0 1.4rem;
		pointer-events: none;
	}
	.dot {
		position: absolute;
		width: 0.35rem;
		height: 0.35rem;
		background: var(--c);
		transform: translate(-50%, -50%);
	}
	/* Le pourcentage reste accroché au sommet ; trop près du haut, il passe dessous. */
	.peak {
		position: absolute;
		padding: 0 0.2rem;
		background: rgb(0 0 0 / 0.8);
		font-size: 0.68rem;
		font-weight: 700;
		line-height: 1.25;
		transform: translate(-50%, calc(-100% - 0.3rem));
	}
	.peak.below {
		transform: translate(-50%, 0.3rem);
	}
	.playhead {
		position: absolute;
		top: 0;
		bottom: 1.4rem;
		left: 0;
		width: 2px;
		background: var(--acc);
		box-shadow: 2px 0 10px var(--acc);
		animation: playhead 14s linear infinite;
	}
	@keyframes playhead {
		to {
			transform: translateX(100cqw);
		}
	}
	.axis {
		position: absolute;
		inset: auto 0 0;
		display: flex;
		justify-content: space-between;
	}
</style>
