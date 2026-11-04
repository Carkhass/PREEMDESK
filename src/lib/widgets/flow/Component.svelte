<script>
	import { glitchCard } from '#lib/fx/glitch.js';
	import Panel from '#lib/ui/Panel.svelte';
	import { layoutColumns, lensLinks } from './layout.js';
	import { routeLinks } from './route.js';

	/**
	 * @type {{
	 *   data: any,
	 *   status: 'ok' | 'warn' | 'down' | 'loading',
	 *   tabs?: import('svelte').Snippet
	 * }}
	 */
	let { data, status, tabs } = $props();

	const STORAGE_KEY = 'preemdesk.flow.lens';
	/** @type {Record<string, string>} */
	const LENS_TITLES = {
		acces: 'ACCÈS',
		entrant: 'ENTRANT',
		stockage: 'STOCKAGE',
		sortant: 'SORTANT',
		maison: 'MAISON',
		tout: 'TOUT'
	};
	/** @type {Record<string, { color: string, dash?: string, name: string, quiet?: boolean }>} */
	const KINDS = {
		https: { color: 'var(--acc)', name: 'requêtes' },
		http: { color: 'var(--acc)', name: 'requêtes' },
		tunnel: { color: 'var(--sec)', name: 'tunnel' },
		dns: { color: 'var(--color-label)', dash: '2 5', name: 'résolution DNS', quiet: true },
		storage: { color: 'var(--d3)', name: 'stockage' },
		mount: { color: 'var(--color-label)', name: 'montage' },
		backup: { color: 'var(--d3)', dash: '2 5', name: 'sauvegarde', quiet: true },
		vpn: { color: 'var(--sec)', dash: '9 4', name: 'sortie VPN' },
		mqtt: { color: 'var(--color-label)', name: 'messages' },
		rtsp: { color: 'var(--color-label)', name: 'vidéo' },
		other: { color: 'var(--color-label)', name: 'flux local' }
	};
	const QUIET = Object.keys(KINDS).filter((kind) => KINDS[kind].quiet);
	/** @type {Record<string, string>} */
	const NODE_COLORS = {
		proxy: 'var(--acc)',
		tunnel: 'var(--sec)',
		vpn: 'var(--sec)',
		nas: 'var(--d3)',
		dns: 'var(--color-label)',
		guest: 'var(--acc)',
		host: 'var(--acc)',
		broker: 'var(--d3)'
	};

	let wanted = $state(/** @type {string | null} */ (null));
	$effect(() => {
		try {
			wanted = localStorage.getItem(STORAGE_KEY);
		} catch {
			// Stockage indisponible : la première vue fait l'affaire.
		}
	});
	/** @param {string} id */
	function choose(id) {
		if (id !== lens) glitchCard(stage ?? null);
		wanted = id;
		try {
			localStorage.setItem(STORAGE_KEY, id);
		} catch {
			// Le choix durera le temps de la page.
		}
	}

	const lenses = $derived(/** @type {string[]} */ (data?.lenses ?? []));
	const lens = $derived(wanted && lenses.includes(wanted) ? wanted : (lenses[0] ?? 'acces'));
	const links = $derived(/** @type {any[]} */ (lensLinks(data?.links ?? [], lens)));
	const nodesById = $derived(new Map((data?.nodes ?? []).map((/** @type {any} */ n) => [n.id, n])));
	const columns = $derived(
		layoutColumns(data?.nodes ?? [], links, { internetFirst: lens === 'tout' })
	);
	const usedKinds = $derived([...new Set(links.map((/** @type {any} */ l) => l.kind))]);
	const legend = $derived(
		[...new Map(usedKinds.map((kind) => [KINDS[kind]?.name, KINDS[kind]])).values()].filter(Boolean)
	);

	/** @type {HTMLElement | undefined} */
	let stage = $state();
	/** @type {any[]} */
	let routes = $state([]);

	/** Les traits partent des vrais bords des blocs, quelle que soit la taille de la carte. */
	function measure() {
		if (!stage) return;
		const origin = stage.getBoundingClientRect();
		// Les tracés vivent dans le repère de la scène, même si une carte est agrandie autour d'elle.
		const scale = origin.width / stage.offsetWidth || 1;
		/** @type {Record<string, import('./route.js').Rect>} */
		const rects = {};
		for (const element of stage.querySelectorAll('[data-port]')) {
			const box = element.getBoundingClientRect();
			rects[/** @type {HTMLElement} */ (element).dataset.port ?? ''] = {
				left: (box.left - origin.left) / scale,
				right: (box.right - origin.left) / scale,
				top: (box.top - origin.top) / scale,
				bottom: (box.bottom - origin.top) / scale
			};
		}
		routes = routeLinks(rects, links, QUIET);
	}

	// Les données et la vue changent les blocs et leurs liens : on remesure.
	$effect(() => {
		void links;
		void columns;
		if (!stage) return;
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(stage);
		return () => observer.disconnect();
	});

	/** @param {string} kind */
	const kindOf = (kind) => KINDS[kind] ?? KINDS.other;
	/** @param {any} node */
	const nodeColor = (node) =>
		node.state === 'down' ? 'var(--color-red)' : (NODE_COLORS[node.kind] ?? 'var(--color-line)');
	const anyMeasured = $derived(links.some((/** @type {any} */ l) => l.rate != null));
</script>

<Panel tag="FLUX // {LENS_TITLES[lens] ?? 'RÉSEAU'}" {status} hasData={!!data} {tabs}>
	{#snippet aside()}
		{#if lenses.length > 1}
			<div class="cw-chain justify-end" role="group" aria-label="Vue du flux">
				{#each lenses as id (id)}
					<button
						type="button"
						class="cw-chain-item"
						aria-pressed={lens === id}
						onclick={() => choose(id)}>{LENS_TITLES[id] ?? id}</button
					>
				{/each}
			</div>
		{/if}
	{/snippet}

	{#if !data.nodes?.length}
		<p class="m-0 py-2 font-mono text-data text-label">
			Rien à dessiner : déclare <code>topology.nodes</code> dans ta config, ou lance la détection en mode
			édition.
		</p>
	{:else}
		<div class="flx">
			<div class="scroller">
				<div
					class="stage"
					bind:this={stage}
					style="grid-template-columns:repeat({columns.length}, minmax(0, 13rem))"
				>
					<svg aria-hidden="true">
						{#each routes as route, i (i)}
							<path
								d={route.d}
								fill="none"
								stroke={route.down ? 'var(--color-red)' : kindOf(route.kind).color}
								stroke-width={route.width.toFixed(1)}
								stroke-opacity={route.down ? 0.9 : route.measured ? 0.45 : 0.65}
								stroke-dasharray={route.down ? '3 5' : kindOf(route.kind).dash}
							/>
						{/each}
						{#each routes as route, i (i)}
							{#if route.text}
								<text class="rate" x={route.x.toFixed(1)} y={route.y.toFixed(1)}>{route.text}</text>
							{/if}
						{/each}
					</svg>

					{#each routes as route, i (i)}
						{#each { length: route.packets.count } as _, p (p)}
							<span
								class="packet"
								class:small={route.packets.small}
								aria-hidden="true"
								style="offset-path:path('{route.d}');--pc:{kindOf(route.kind)
									.color};animation-duration:{route.packets.seconds.toFixed(2)}s;animation-delay:{(
									(p / route.packets.count) *
									route.packets.seconds
								).toFixed(2)}s"
							></span>
						{/each}
					{/each}

					{#each columns as column, c (c)}
						<div class="column">
							{#each column as id (id)}
								{@const node = /** @type {any} */ (nodesById.get(id))}
								<div
									class="node cw-halo"
									class:off={node.state === 'down'}
									data-port={id}
									data-search
									style="--c:{nodeColor(node)};--halo:{nodeColor(node)}"
								>
									<b>{node.name}</b>
									<span class="sub"
										>{node.state === 'down'
											? 'HORS LIGNE'
											: [node.sub, node.total].filter(Boolean).join(' · ')}</span
									>
								</div>
							{/each}
						</div>
					{/each}
				</div>
			</div>

			<div class="legend font-mono">
				{#each legend as kind (kind.name)}
					<span
						><i style="border-top:2px {kind.dash ? 'dashed' : 'solid'} {kind.color}"
						></i>{kind.name}</span
					>
				{/each}
				<span class="legend-note"
					>{anyMeasured ? 'chiffre et épaisseur = mesuré · ' : ''}trait fin = non mesuré{data.detected
						? ' · détecté, non enregistré'
						: ''}</span
				>
			</div>
		</div>
	{/if}
</Panel>

<style>
	.flx {
		flex: 1;
		min-height: 9rem;
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		container-type: size;
	}
	/* Sur téléphone, le schéma garde sa lisibilité et défile dans sa carte. */
	.scroller {
		flex: 1;
		min-height: 0;
		display: flex;
		overflow: auto;
	}
	.stage {
		position: relative;
		flex: 1;
		min-width: 34rem;
		display: grid;
		justify-content: space-between;
		column-gap: 3rem;
		overflow: hidden;
	}
	svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		overflow: visible;
		pointer-events: none;
	}
	.rate {
		font-family: var(--font-mono);
		font-size: 0.68rem;
		font-weight: 700;
		fill: var(--color-bright);
		text-anchor: middle;
		paint-order: stroke;
		stroke: #05050a;
		stroke-width: 3px;
	}
	.packet {
		position: absolute;
		top: 0;
		left: 0;
		z-index: 2;
		width: 6px;
		height: 6px;
		background: var(--pc);
		box-shadow: var(
			--no-glow,
			0 0 calc(7px * var(--glow))
				color-mix(in srgb, var(--pc) min(100%, 100% * var(--glow)), transparent)
		);
		opacity: 0;
		offset-anchor: center;
		offset-rotate: 0deg;
		animation: packet linear infinite;
	}
	.packet.small {
		width: 4px;
		height: 4px;
		box-shadow: var(
			--no-glow,
			0 0 calc(4px * var(--glow))
				color-mix(in srgb, var(--pc) min(100%, 100% * var(--glow)), transparent)
		);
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
	.column {
		position: relative;
		z-index: 3;
		display: grid;
		grid-auto-rows: minmax(1.7rem, 1fr);
		align-items: center;
		gap: 0.25rem;
		min-height: 0;
		min-width: 0;
	}
	.node {
		display: flex;
		flex-direction: column;
		justify-content: center;
		min-width: 0;
		min-height: 1.6rem;
		padding: 0.15rem 0.55rem;
		border: 1px solid var(--c);
		background: #000;
		line-height: 1.15;
	}
	.node b {
		overflow: hidden;
		color: var(--color-bright);
		font-size: 0.95rem;
		letter-spacing: 0.04em;
		text-overflow: ellipsis;
		text-transform: uppercase;
		white-space: nowrap;
	}
	.sub {
		overflow: hidden;
		color: var(--color-label);
		font-family: var(--font-mono);
		font-size: 0.62rem;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.node.off b,
	.node.off .sub {
		color: var(--color-red);
	}
	.legend {
		flex: none;
		display: flex;
		flex-wrap: wrap;
		gap: 0.1rem 1rem;
		align-items: center;
		color: var(--color-label);
		font-size: 0.62rem;
	}
	.legend span {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
	}
	.legend i {
		display: inline-block;
		width: 1.2rem;
	}
	.legend-note {
		margin-left: auto;
	}
	@media (max-width: 1180px) {
		.flx {
			min-height: 22rem;
		}
	}
	@container (max-height: 11.5rem) {
		.legend {
			display: none;
		}
	}
	@container (max-height: 9.5rem) {
		.sub {
			display: none;
		}
	}
</style>
