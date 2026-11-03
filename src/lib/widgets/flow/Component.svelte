<script>
	import Panel from '#lib/ui/Panel.svelte';
	import { routeLinks } from './route.js';

	/**
	 * @type {{
	 *   data: any,
	 *   status: 'ok' | 'warn' | 'down' | 'loading',
	 *   tabs?: import('svelte').Snippet
	 * }}
	 */
	let { data, status, tabs } = $props();

	/** @type {HTMLElement | undefined} */
	let stage = $state();
	/** @type {ReturnType<typeof routeLinks>} */
	let routes = $state([]);

	/** @param {string} tone */
	const color = (tone) => (tone === 'sec' ? 'var(--sec)' : 'var(--acc)');

	/** @param {{ state?: string, tone?: string }} node */
	const nodeColor = (node) =>
		node.state === 'down' ? 'var(--color-red)' : node.tone ? color(node.tone) : null;

	/** Les traits partent des vrais bords des blocs, quelle que soit la taille de la carte. */
	function measure() {
		if (!stage) return;
		const origin = stage.getBoundingClientRect();
		/** @type {Record<string, import('./route.js').Rect>} */
		const rects = {};
		for (const element of stage.querySelectorAll('[data-port]')) {
			const box = element.getBoundingClientRect();
			rects[/** @type {HTMLElement} */ (element).dataset.port ?? ''] = {
				left: box.left - origin.left,
				right: box.right - origin.left,
				top: box.top - origin.top,
				bottom: box.bottom - origin.top
			};
		}
		routes = routeLinks(rects, data?.links ?? []);
	}

	// Les données changent les blocs et leurs liens : on remesure à chaque relevé.
	$effect(() => {
		void data;
		if (!stage) return;
		const observer = new ResizeObserver(measure);
		observer.observe(stage);
		for (const element of stage.querySelectorAll('[data-port]')) observer.observe(element);
		return () => observer.disconnect();
	});
</script>

<Panel tag="FLUX // ENTRANT" {status} hasData={!!data} {tabs}>
	{#snippet aside()}
		<span class="hidden truncate font-mono text-[.7rem] text-label min-[1400px]:inline"
			>{data.routes}</span
		>
	{/snippet}

	{#if data.unconfigured}
		<p class="m-0 py-2 font-mono text-data text-label">
			Schéma non déclaré : ajoute <code>topology.flow</code> à ta config.
		</p>
	{:else}
		<div class="scroller">
			<div class="stage" bind:this={stage}>
				<svg aria-hidden="true">
					{#each routes as route, i (i)}
						<path
							d={route.d}
							fill="none"
							stroke={route.down ? 'var(--color-red)' : color(route.tone ?? 'acc')}
							stroke-dasharray={route.down ? '2 5' : route.dashed ? '6 5' : undefined}
						/>
					{/each}
				</svg>

				{#each routes as route, i (i)}
					{#if !route.down}
						<span
							class="packet"
							aria-hidden="true"
							style="offset-path:path('{route.d}');--pc:{color(
								route.tone ?? 'acc'
							)};animation-duration:{route.duration}s;animation-delay:{route.delay}s"
						></span>
					{/if}
				{/each}

				{#each data.nodes as node (node.id)}
					{@const accent = nodeColor(node)}
					<div
						class="node cw-halo"
						data-port={node.id}
						data-search
						style="grid-column:{node.col};grid-row:{node.row};{accent
							? `border-color:${accent};--halo:${accent}`
							: '--halo:var(--color-label)'}"
					>
						<div class="cw-label">{node.label}</div>
						<div class="font-bold text-bright">{node.name}</div>
						{#if node.state === 'down'}<span class="cw-alert-text font-mono text-micro"
								>HORS LIGNE</span
							>{/if}
					</div>
				{/each}

				<ul class="guests m-0 list-none p-0">
					{#each data.guests as guest (guest.id)}
						<li
							class="guest cw-halo"
							class:off={guest.state === 'down'}
							data-port={guest.id}
							data-search
						>
							<span class="font-mono text-[.7rem] text-acc">{guest.id}</span>
							<span class="truncate font-semibold text-bright">{guest.name}</span>
							<span class="ml-auto font-mono text-micro text-label"
								>{guest.state === 'down' ? 'arrêté' : guest.ip}</span
							>
						</li>
					{/each}
				</ul>
			</div>
		</div>
	{/if}
</Panel>

<style>
	/* Sur téléphone, le schéma garde sa lisibilité et défile dans sa carte. */
	.scroller {
		flex: 1;
		min-height: 0;
		display: flex;
		overflow-x: auto;
	}
	.stage {
		position: relative;
		flex: 1;
		min-width: 34rem;
		min-height: 6.5rem;
		display: grid;
		grid-template-columns: repeat(3, auto) minmax(11rem, 13rem);
		grid-template-rows: 1fr 1fr;
		justify-content: space-between;
		align-items: center;
		justify-items: center;
	}
	svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		overflow: visible;
	}
	.packet {
		position: absolute;
		top: 0;
		left: 0;
		z-index: 1;
		width: 0.45rem;
		height: 0.45rem;
		background: var(--pc);
		box-shadow: 0 0 8px var(--pc);
		opacity: 0;
		offset-anchor: center;
		offset-rotate: 0deg;
		animation: packet linear infinite;
	}
	@keyframes packet {
		0% {
			offset-distance: 0%;
			opacity: 0;
		}
		8%,
		92% {
			opacity: 1;
		}
		100% {
			offset-distance: 100%;
			opacity: 0;
		}
	}
	.node {
		position: relative;
		z-index: 2;
		padding: 0.35rem 0.7rem;
		line-height: 1.15;
		border: 1px solid var(--color-line);
		background: #000;
		text-align: center;
		white-space: nowrap;
	}
	.guests {
		position: relative;
		z-index: 2;
		grid-column: 4;
		grid-row: 1 / 3;
		align-self: stretch;
		justify-self: stretch;
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		gap: 2px;
	}
	.guest {
		display: flex;
		align-items: baseline;
		gap: 0.45rem;
		min-width: 0;
		padding: 0 0.5rem;
		border: 1px solid var(--color-line);
		background: #000;
		font-size: 0.8rem;
		line-height: 1.2;
		white-space: nowrap;
	}
	.guest.off {
		border-color: var(--color-red);
		--halo: var(--color-red);
	}
</style>
