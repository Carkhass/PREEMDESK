<script>
	import { barWidth, percent } from '#lib/format.js';
	import Panel from '#lib/ui/Panel.svelte';
	import Sparkline from '#lib/ui/Sparkline.svelte';

	/**
	 * @type {{
	 *   data: any,
	 *   status: 'ok' | 'warn' | 'down' | 'loading',
	 *   options?: { chart?: boolean }
	 * }}
	 */
	let { data, status, options = {} } = $props();
</script>

<Panel tag="{data?.name ?? 'NŒUD'} // SYS" {status} hasData={!!data}>
	{#snippet aside()}
		<span class="flex items-center gap-1.5 font-mono text-[.7rem] text-green">
			<span class="cw-dot"></span>ONLINE · {data.uptime}
		</span>
	{/snippet}

	<div data-search>
		<h3 class="m-0 text-xl font-bold tracking-[.12em] text-bright">{data.name}</h3>
		<p class="cw-label m-0">{data.spec}</p>
	</div>

	<div class="flex justify-around py-1">
		{#each [{ label: 'cpu', value: data.cpu, color: 'var(--acc)', radar: true }, { label: 'ram', value: data.ram, color: 'var(--sec)', radar: false }] as ring (ring.label)}
			<div
				class="gauge"
				data-search
				style="--ring:{ring.color};background:conic-gradient({ring.color} 0 {barWidth(
					ring.value
				)}, var(--color-line-soft) 0)"
			>
				{#if ring.radar}<div class="radar"></div>{/if}
				<div class="gauge-in">
					<div>
						<div class="font-mono text-[1.6rem] leading-tight" style="color:{ring.color}">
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
							? 'cw-alert-text'
							: 'text-bright'}">{metric.value}</span
					>
				</div>
				{#if options.chart && metric.history}
					<div class="mt-1">
						<Sparkline
							values={metric.history}
							color={metric.warn ? 'var(--color-red)' : metric.color}
							alert={metric.warn}
						/>
					</div>
				{:else}
					<div
						class="cw-seg mt-1.5"
						class:cw-seg-alert={metric.warn}
						style="--c:{metric.warn ? 'var(--color-red)' : metric.color}"
					>
						<div style="width:{barWidth(metric.pct)}"></div>
					</div>
				{/if}
			</div>
		{/each}
	</div>

	<div class="flex items-center justify-between gap-3 font-mono text-data" data-search>
		<span class="text-bright">{data.net}</span>
		<span class="text-label">{data.pressure}</span>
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
		box-shadow: 0 0 0.9rem color-mix(in srgb, var(--ring) 28%, transparent);
		transition: background 0.4s;
	}
	.gauge-in {
		display: grid;
		place-items: center;
		width: 5.8rem;
		height: 5.8rem;
		border-radius: 50%;
		background: #000;
		text-align: center;
	}
	.radar {
		position: absolute;
		inset: -0.45rem;
		border: 1px dashed color-mix(in srgb, var(--sec) 60%, transparent);
		border-radius: 50%;
		animation: radar 14s linear infinite;
	}
	@keyframes radar {
		to {
			transform: rotate(360deg);
		}
	}
</style>
