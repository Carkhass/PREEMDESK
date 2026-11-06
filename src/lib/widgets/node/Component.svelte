<script>
	import { barWidth, percent } from '#lib/format.js';
	import Panel from '#lib/ui/Panel.svelte';
	import Sparkline from '#lib/ui/Sparkline.svelte';

	/**
	 * @type {{
	 *   data: any,
	 *   status: 'ok' | 'warn' | 'down' | 'loading',
	 *   options?: { chart?: boolean },
	 *   source?: 'live' | 'mock'
	 * }}
	 */
	let { data, status, options = {}, source } = $props();

	/** Rayon de l'anneau dans son repère de 100 : milieu du trait de 8,5 (voir `.arc circle`). */
	const RING_RADIUS = 45.75;
</script>

<Panel tag="{data?.name ?? 'NŒUD'} // SYS" {status} hasData={!!data}>
	{#snippet aside()}
		<span class="flex items-center gap-1.5 font-mono text-[.7rem] text-green">
			<span class="cw-dot"></span>{source === 'mock' ? 'DÉMO' : 'ONLINE'} · {data.uptime}
		</span>
	{/snippet}

	<div data-search>
		<h3 class="m-0 text-xl font-bold tracking-[.12em] text-bright">{data.name}</h3>
		<p class="cw-label m-0">{data.spec}</p>
	</div>

	<div class="flex justify-around py-1">
		{#each [{ label: 'cpu', value: data.cpu, color: 'var(--acc)' }, { label: 'ram', value: data.ram, color: 'var(--sec)' }] as ring (ring.label)}
			<div class="gauge" data-search style="--ring:{ring.color}">
				<svg class="arc track" viewBox="0 0 100 100" aria-hidden="true">
					<circle cx="50" cy="50" r={RING_RADIUS} />
				</svg>
				<!-- À part : le halo suit le seul arc allumé, à l'intérieur comme à l'extérieur de l'anneau. -->
				<svg class="arc lit" viewBox="0 0 100 100" aria-hidden="true">
					<circle
						cx="50"
						cy="50"
						r={RING_RADIUS}
						pathLength="100"
						stroke-dasharray="{parseFloat(barWidth(ring.value))} 100"
					/>
				</svg>
				<div class="gauge-in">
					<div>
						<div
							class="gauge-value font-mono text-[1.6rem] leading-tight"
							style="color:{ring.color}"
						>
							{percent(ring.value)}
						</div>
						<div class="cw-label">{ring.label}</div>
					</div>
				</div>
			</div>
		{/each}
	</div>

	<div class="grid grid-cols-2 gap-x-4 gap-y-2.5">
		{#each data.metrics as metric (metric.label)}
			<div data-search>
				<div class="flex items-center justify-between gap-2">
					<span class="cw-label">{metric.label}</span>
					<span
						class="font-mono text-[.8rem] whitespace-nowrap {metric.warn
							? 'cw-warn-text'
							: 'text-bright'}">{metric.value}</span
					>
				</div>
				{#if options.chart && metric.history}
					<div class="mt-1">
						<Sparkline
							values={metric.history}
							color={metric.warn ? 'var(--color-warn)' : metric.color}
							alert={metric.warn}
						/>
					</div>
				{:else}
					<div
						class="cw-seg mt-1.5"
						class:cw-seg-alert={metric.warn}
						style="--c:{metric.warn ? 'var(--color-warn)' : metric.color}"
					>
						<div style="width:{barWidth(metric.pct)}"></div>
					</div>
				{/if}
			</div>
		{/each}
	</div>

	<!-- Chaque mesure reste d'un bloc : faute de place, la seconde passe à la ligne, jamais une moitié d'unité. -->
	<div
		class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 font-mono text-data"
		data-search
	>
		<span class="whitespace-nowrap text-bright">{data.net}</span>
		<span class="ml-auto whitespace-nowrap text-label">{data.pressure}</span>
	</div>
</Panel>

<style>
	.gauge {
		position: relative;
		display: grid;
		place-items: center;
		width: 7rem;
		height: 7rem;
		border-radius: 50%;
	}
	/* Le disque noir passe sous les arcs : le glow de l'anneau se pose dessus. */
	.gauge::before {
		content: '';
		position: absolute;
		inset: 8.5%;
		border-radius: 50%;
		background: #000;
	}
	.arc {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		transform: rotate(-90deg);
	}
	.arc circle {
		fill: none;
		stroke-width: 8.5;
	}
	.track circle {
		stroke: var(--color-line-soft);
	}
	.lit circle {
		stroke: var(--ring);
		transition: stroke-dasharray 0.4s;
	}
	/* Même lumière que les jauges néon, posée sur le dessin de l'arc plutôt que sur une boîte. */
	.lit {
		filter: var(
			--no-glow,
			drop-shadow(
					0 0 calc(0.2rem * var(--glow))
						color-mix(in srgb, var(--ring) min(100%, 80% * var(--glow)), transparent)
				)
				drop-shadow(
					0 0 calc(0.55rem * var(--glow))
						color-mix(in srgb, var(--ring) min(100%, 45% * var(--glow)), transparent)
				)
		);
	}
	:global(.still) .lit circle {
		transition: none;
	}
	@media (prefers-reduced-motion: reduce) {
		.lit circle {
			transition: none;
		}
	}
	.gauge-in {
		position: relative;
		display: grid;
		place-items: center;
		width: 5.8rem;
		height: 5.8rem;
		border-radius: 50%;
		text-align: center;
	}
	/* Écran bas : des anneaux plus petits, pour que la page tienne sans défiler. */
	@media (min-width: 1181px) and (max-height: 820px) {
		.gauge {
			width: 5.6rem;
			height: 5.6rem;
		}
		.gauge-in {
			width: 4.6rem;
			height: 4.6rem;
		}
	}
	/* Les anneaux suivent la hauteur imposée à la carte. */
	@container card (min-height: 1px) {
		.gauge {
			width: clamp(4.5rem, min(28cqh, 40cqw), 16rem);
			height: clamp(4.5rem, min(28cqh, 40cqw), 16rem);
		}
		.gauge-in {
			width: 83%;
			height: 83%;
		}
		.gauge-value {
			font-size: clamp(1.05rem, min(7.5cqh, 9cqw), 3.4rem);
		}
	}
</style>
