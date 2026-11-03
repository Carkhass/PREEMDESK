<script>
	import { polylinePoints } from '#lib/format.js';
	import Panel from '#lib/ui/Panel.svelte';

	/** @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading' }} */
	let { data, status } = $props();

	const WIDTH = 470;
	const GRID = `M0 25H${WIDTH}M0 50H${WIDTH}M0 75H${WIDTH}M117 0V100M235 0V100M352 0V100`;

	const ram = $derived(data ? polylinePoints(data.ram, WIDTH) : '');
</script>

<Panel tag="TRAFIC // 24 H" {status} hasData={!!data}>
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
		<div class="playhead"></div>
		<div class="axis font-mono text-micro text-label">
			<span>-24h</span><span>-18h</span><span>-12h</span><span>-6h</span>
			<span class="text-acc">now</span>
		</div>
	</div>

	<div class="flex items-center justify-between gap-3 font-mono text-[.7rem] text-label">
		<span>pic i/o <span class="text-pink">{data.peak.value}</span> {data.peak.when}</span>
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
		min-height: 6rem;
		container-type: size;
	}
	svg {
		position: absolute;
		inset: 0 0 1.4rem;
		width: 100%;
		height: calc(100% - 1.4rem);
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
