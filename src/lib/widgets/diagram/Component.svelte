<script>
	import { barWidth } from '#lib/format.js';
	import Panel from '#lib/ui/Panel.svelte';

	/**
	 * @type {{
	 *   data: any,
	 *   status: 'ok' | 'warn' | 'down' | 'loading',
	 *   tabs?: import('svelte').Snippet
	 * }}
	 */
	let { data, status, tabs } = $props();

	/**
	 * Une panne remplace la couleur de la boîte.
	 * @param {{ state?: string }} box
	 * @param {string} accent
	 */
	const boxStyle = (box, accent) => {
		const color = box.state === 'down' ? 'var(--color-red)' : accent;
		return `border-color:${color};--halo:${color}`;
	};
</script>

<Panel tag="CONFIG // HOMELAB" {status} hasData={!!data} {tabs}>
	{#snippet aside()}
		<span class="font-mono text-[.7rem] text-label">{data.subnet}</span>
	{/snippet}

	{#if data.unconfigured}
		<p class="m-0 py-2 font-mono text-data text-label">
			Schéma non déclaré : ajoute <code>topology.diagram</code> à ta config.
		</p>
	{:else}
		<div class="flex min-h-0 flex-1 items-center overflow-hidden leading-[1.15]">
			<div class="flex w-48 flex-none flex-col">
				<div
					class="cw-box cw-halo !px-2.5 !py-0.5"
					style={data.wan.state === 'down'
						? boxStyle(data.wan, 'var(--color-label)')
						: '--halo:var(--color-label)'}
					data-search
				>
					<div class="cw-label">{data.wan.label}</div>
					<div class="font-bold text-bright">{data.wan.name}</div>
					<div class="font-mono text-micro text-label">{data.wan.meta}</div>
				</div>
				<div class="mx-auto h-1 w-0.5 bg-sec"></div>
				<div
					class="cw-box cw-halo !px-2.5 !py-0.5"
					style={boxStyle(data.router, 'var(--sec)')}
					data-search
				>
					<div class="cw-label">{data.router.label}</div>
					<div class="font-bold text-bright">{data.router.name}</div>
					<div class="font-mono text-micro text-label">{data.router.meta}</div>
				</div>
			</div>

			<div class="wire w-8"></div>

			<div
				class="cw-box cw-halo !px-2.5 !py-1 flex min-w-0 flex-1 flex-col gap-1"
				style="border-color:var(--acc)"
			>
				<div class="flex items-center justify-between gap-3" data-search>
					<span>
						<span class="cw-label">{data.host.label}</span>
						<span class="cw-fill-text text-[1.1rem] font-bold">{data.host.name}</span>
					</span>
					<span class="truncate font-mono text-micro text-label">{data.host.meta}</span>
				</div>
				<div class="grid grid-cols-3 gap-1.5">
					{#each data.guests as guest (guest.id)}
						<div class="border border-line bg-black px-2 py-0.5" data-search>
							<div class="flex items-center justify-between gap-2">
								<span class="font-mono text-micro text-acc"
									>{[guest.id, guest.kind, guest.ip].filter(Boolean).join(' · ')}</span
								>
								<span
									class="cw-dot"
									style={guest.state === 'down' ? '--dot:var(--color-red)' : undefined}
									title={guest.state === 'down' ? 'arrêté' : 'actif'}
								></span>
							</div>
							<div class="truncate font-semibold text-bright">{guest.name}</div>
						</div>
					{/each}
				</div>
			</div>

			<div class="flex flex-none flex-col items-center whitespace-nowrap">
				<span class="font-mono text-micro text-sec">{data.link.top}</span>
				<div class="wire w-10"></div>
				<span class="font-mono text-micro text-sec">{data.link.bottom}</span>
			</div>

			<div
				class="cw-box cw-halo !px-2.5 !py-1.5 w-44 flex-none"
				style={boxStyle(data.nas, 'var(--sec)')}
				data-search
			>
				<div class="cw-label">{data.nas.label}</div>
				<div class="font-bold text-bright">{data.nas.name}</div>
				{#if data.nas.pct !== null}
					<div class="cw-seg my-1.5" style="--c:var(--sec)">
						<div style="width:{barWidth(data.nas.pct)}"></div>
					</div>
				{/if}
				<div class="font-mono text-micro text-label">
					{#each data.nas.shares as share (share)}
						<div>{share}</div>
					{/each}
				</div>
			</div>
		</div>
	{/if}
</Panel>

<style>
	.wire {
		flex: none;
		height: 2px;
		background: repeating-linear-gradient(90deg, var(--sec) 0 0.4rem, transparent 0.4rem 0.7rem);
		background-size: 0.7rem 2px;
		animation: wire 1s linear infinite;
	}
	@keyframes wire {
		to {
			background-position: 0.7rem 0;
		}
	}
</style>
