<script>
	import Panel from '#lib/ui/Panel.svelte';
	import { createScene, isStill } from './scene.js';

	/** @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading' }} */
	let { data, status } = $props();

	const CYCLE_MS = 3500;
	const TOUCH_HOLD_MS = 30000;
	/** @type {Record<string, { marks: string, label: string }>} */
	const IMPACTS = {
		critique: { marks: '▲▲▲', label: 'CRITIQUE' },
		alerte: { marks: '▲▲△', label: 'ALERTE' },
		info: { marks: '▲△△', label: 'INFO' }
	};

	const nodes = $derived(/** @type {any[]} */ (data?.nodes ?? []));
	const links = $derived(/** @type {any[]} */ (data?.links ?? []));
	const anomalies = $derived(nodes.filter((node) => node.state === 'down'));
	// La liste suit l'ordre de lecture : la bordure, l'hôte, les invités, le reste.
	const targets = $derived(
		[...nodes].sort((a, b) => Number(Boolean(a.guest)) - Number(Boolean(b.guest)))
	);

	let wanted = $state('');
	/** Curseur, doigt ou clavier dans la carte : le scanner laisse faire. */
	let inside = $state(false);
	/** @type {HTMLElement | undefined} */
	let view = $state();
	const selected = $derived(nodes.find((node) => node.id === wanted) ?? anomalies[0] ?? nodes[0]);

	/** @type {SVGSVGElement | undefined} */
	let svg = $state();
	/** @type {ReturnType<typeof createScene> | undefined} */
	let scene;

	$effect(() => {
		if (!svg) return;
		const created = createScene(svg, {
			onpick: (id) => (wanted = id)
		});
		scene = created;
		return () => {
			created.destroy();
			scene = undefined;
		};
	});
	$effect(() => {
		if (svg) scene?.update(nodes, links);
	});
	$effect(() => {
		if (selected) scene?.select(selected.id);
	});

	$effect(() => {
		if (!view) return;
		const element = view;
		/** @type {ReturnType<typeof setTimeout> | undefined} */
		let release;
		/** @param {PointerEvent} event */
		const enter = (event) => {
			clearTimeout(release);
			inside = true;
			// Un doigt ne « sort » jamais de la carte : la main revient au scanner après un moment.
			if (event.pointerType !== 'mouse')
				release = setTimeout(() => (inside = false), TOUCH_HOLD_MS);
		};
		/** @param {PointerEvent} event */
		const leave = (event) => {
			if (event.pointerType === 'mouse') inside = false;
		};
		const focus = () => (inside = true);
		const blur = () => (inside = false);
		element.addEventListener('pointerenter', enter);
		element.addEventListener('pointerdown', enter);
		element.addEventListener('pointerleave', leave);
		element.addEventListener('focusin', focus);
		element.addEventListener('focusout', blur);
		return () => {
			clearTimeout(release);
			element.removeEventListener('pointerenter', enter);
			element.removeEventListener('pointerdown', enter);
			element.removeEventListener('pointerleave', leave);
			element.removeEventListener('focusin', focus);
			element.removeEventListener('focusout', blur);
		};
	});

	// Le scanner passe de cible en cible tant que le curseur est ailleurs. Une panne le retient :
	// il ne parcourt plus que ce qui est tombé.
	$effect(() => {
		if (inside || !nodes.length || !svg) return;
		const stage = svg;
		const timer = setInterval(() => {
			// Un desk caché n'a rien à scanner.
			if (isStill(stage) || document.hidden || !stage.clientWidth) return;
			const round = anomalies.length ? anomalies : nodes;
			const at = round.findIndex((node) => node.id === selected?.id);
			wanted = round[(at + 1) % round.length].id;
		}, CYCLE_MS);
		return () => clearInterval(timer);
	});

	const down = $derived(selected?.state === 'down');
	const stateText = $derived(
		down ? 'HORS LIGNE' : selected?.state === 'up' ? 'EN LIGNE' : 'ÉTAT INCONNU'
	);
	const meters = $derived(
		selected
			? [
					{ label: 'CPU', value: selected.cpu },
					{ label: 'RAM', value: selected.ram },
					{ label: 'PLEIN', value: selected.full }
				].filter((meter) => meter.value != null)
			: []
	);
	const infos = $derived(
		selected ? [selected.sub, selected.total].filter(Boolean).join(' · ') : ''
	);
</script>

<Panel tag="TOPOLOGIE // HOMELAB" {status} hasData={!!data}>
	{#snippet aside()}
		<span
			class="font-mono text-[.7rem]"
			class:alarm={anomalies.length}
			class:text-label={!anomalies.length}
		>
			{#if anomalies.length}
				{anomalies.length} ANOMALIE{anomalies.length > 1 ? 'S' : ''}
			{:else}
				{nodes.length} NŒUDS · NOMINAL
			{/if}
			{#if data.detected}· DÉTECTÉ{/if}
		</span>
	{/snippet}

	{#if !nodes.length}
		<p class="m-0 py-2 font-mono text-data text-label">
			Rien à dessiner : aucune source ne décrit encore ton réseau. Ajoute Proxmox à ta config, ou
			déclare
			<code>topology.nodes</code>.
		</p>
	{:else}
		<div class="view" bind:this={view}>
			<div class="layout">
				<div class="targets font-mono">
					<h3>CIBLES</h3>
					{#each targets as node (node.id)}
						<button
							type="button"
							class="target"
							class:down={node.state === 'down'}
							aria-pressed={selected?.id === node.id}
							onclick={() => (wanted = node.id)}
						>
							<span class="dot" class:unknown={node.state === 'unknown'}></span>
							<span class="truncate">{node.name.toLowerCase()}</span>
						</button>
					{/each}
				</div>

				<div class="stage">
					<svg bind:this={svg} aria-hidden="true"></svg>
				</div>

				{#if selected}
					<aside class="data font-mono" class:alert={down} aria-label="Fiche de {selected.name}">
						<span class="data-tab">DATA</span>
						<div>
							<small>RÉSULTAT DU SCAN</small>
							<div class="who">{selected.name.toUpperCase()}</div>
						</div>
						<div class="extra">
							<small>RÔLE</small>
							<div class="val">{selected.role}</div>
						</div>
						<div>
							<small>ÉTAT</small>
							<div class="val" class:ok={selected.state === 'up'} class:bad={down}>
								{stateText}{selected.ip ? ` · ${selected.ip}` : ''}
							</div>
						</div>
						{#if meters.length}
							<hr class="extra" />
							{#each meters as meter (meter.label)}
								<div class="meter extra">
									<span>{meter.label}</span>
									<div class="bar"><i style="width:{down ? 0 : meter.value}%"></i></div>
									<b>{down ? '—' : `${meter.value} %`}</b>
								</div>
							{/each}
						{/if}
						{#if infos && !down}
							<div class="extra">
								<small>INFOS</small>
								<div class="val">{infos}</div>
							</div>
						{/if}
						{#if selected.services}
							<div class="extra">
								<small>SERVICES</small>
								<div class="val">{selected.services}</div>
							</div>
						{/if}
						{#if selected.impact && IMPACTS[selected.impact]}
							<div>
								<small>SI ÇA TOMBE</small>
								<div class="impact">
									{IMPACTS[selected.impact].marks}
									{IMPACTS[selected.impact].label}
								</div>
							</div>
						{/if}
					</aside>
				{/if}
			</div>
		</div>
	{/if}
</Panel>

<style>
	.alarm {
		color: var(--color-red);
	}
	.view {
		position: relative;
		flex: 1;
		min-height: 18rem;
		display: flex;
		container-type: inline-size;
	}
	.layout {
		flex: 1;
		min-width: 0;
		display: flex;
		gap: 0.8rem;
	}
	.targets {
		flex: none;
		width: 10.5rem;
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		overflow-y: auto;
		font-size: 0.68rem;
	}
	.targets h3 {
		margin: 0 0 0.25rem;
		color: var(--color-label);
		font-size: 0.62rem;
		font-weight: 400;
		letter-spacing: 0.16em;
	}
	.target {
		flex: none;
		display: flex;
		align-items: center;
		gap: 0.4rem;
		min-height: max(1.65rem, 24px);
		padding: 0 0.45rem;
		border: 1px solid transparent;
		background: rgb(255 255 255 / 0.03);
		color: var(--color-bright);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	@media (pointer: coarse) {
		.target {
			min-height: 44px;
		}
	}
	.target .dot {
		flex: none;
		width: 0.4rem;
		height: 0.4rem;
		background: var(--color-green);
	}
	.target .dot.unknown {
		background: var(--color-label);
	}
	.target.down {
		color: var(--color-red);
	}
	.target.down .dot {
		background: var(--color-red);
	}
	.target[aria-pressed='true'] {
		border-color: var(--acc);
		background: color-mix(in srgb, var(--acc) 16%, #000);
		color: #fff;
		font-weight: 700;
	}

	.stage {
		position: relative;
		flex: 1;
		min-width: 0;
		overflow: hidden;
		cursor: crosshair;
	}
	svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}
	.stage :global(.grid-line) {
		fill: none;
		stroke: rgb(255 255 255 / 0.06);
	}
	.stage :global(.node polygon) {
		stroke: var(--c);
		stroke-width: 1;
		stroke-linejoin: round;
		transition: fill 0.2s;
	}
	.stage :global(.top) {
		fill: color-mix(in srgb, var(--c) 22%, #05050a);
	}
	.stage :global(.side) {
		fill: color-mix(in srgb, var(--c) 10%, #05050a);
	}
	.stage :global(.node.selected .top) {
		fill: color-mix(in srgb, var(--c) 55%, #05050a);
	}
	.stage :global(.node.selected .side) {
		fill: color-mix(in srgb, var(--c) 26%, #05050a);
	}
	.stage :global(.node.selected polygon) {
		stroke: #fff;
		stroke-width: 1.4;
	}
	.stage :global(.node polygon.level) {
		fill: var(--c);
		stroke: none;
		opacity: 0.8;
		pointer-events: none;
	}
	.stage :global(.node.is-down) {
		--c: var(--color-red) !important;
	}
	.stage :global(.node.is-down .top),
	.stage :global(.node.is-down .side) {
		animation: alarm 1.2s steps(2) infinite;
	}
	@keyframes alarm {
		50% {
			opacity: 0.45;
		}
	}
	.stage :global(.link) {
		fill: none;
		stroke: var(--c);
		stroke-opacity: 0.45;
	}
	.stage :global(.link.off) {
		stroke: var(--color-red);
		stroke-dasharray: 3 5;
		stroke-opacity: 0.9;
	}
	.stage :global(.label) {
		font-family: var(--font-mono);
		font-size: 10.5px;
		font-weight: 700;
		fill: var(--color-bright);
		text-anchor: middle;
		paint-order: stroke;
		stroke: #05050a;
		stroke-width: 3px;
		pointer-events: none;
	}
	.stage :global(.label.down) {
		fill: var(--color-red);
	}
	.stage :global(.label.sel) {
		fill: #fff;
	}
	.stage :global(.reticle) {
		fill: none;
		stroke: #fff;
		stroke-width: 1.1;
		pointer-events: none;
		filter: var(
			--no-glow,
			drop-shadow(
				0 0 calc(2px * var(--glow))
					color-mix(in srgb, var(--acc) min(100%, 100% * var(--glow)), transparent)
			)
		);
	}
	.stage :global(.reticle.alert) {
		stroke: var(--color-red);
		filter: var(
			--no-glow,
			drop-shadow(
				0 0 calc(3px * var(--glow))
					color-mix(in srgb, var(--color-red) min(100%, 100% * var(--glow)), transparent)
			)
		);
	}
	.stage :global(.reticle .spin) {
		animation: spin 7s linear infinite;
		transform-box: fill-box;
		transform-origin: center;
	}
	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}
	.stage :global(.leader) {
		fill: none;
		stroke: var(--acc);
		stroke-opacity: 0.7;
		stroke-dasharray: 2 3;
		pointer-events: none;
	}
	.stage :global(.leader.alert) {
		stroke: var(--color-red);
	}

	.data {
		flex: none;
		width: 15.5rem;
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		padding: 0.5rem 0.7rem;
		border: 1px solid color-mix(in srgb, var(--acc) 55%, transparent);
		background: linear-gradient(170deg, color-mix(in srgb, var(--acc) 14%, #05050a), #05050a 60%);
		font-size: 0.7rem;
		overflow: hidden;
		transform: perspective(70rem) rotateY(-7deg);
		transform-origin: right center;
	}
	.data.alert {
		border-color: var(--color-red);
		background: linear-gradient(170deg, rgb(255 26 26 / 0.22), #05050a 60%);
	}
	.data-tab {
		align-self: flex-start;
		padding: 0.1rem 0.5rem;
		background: var(--acc);
		color: #000;
		font-size: 0.64rem;
		font-weight: 700;
		letter-spacing: 0.14em;
	}
	.alert .data-tab {
		background: var(--color-red);
	}
	.data small {
		display: block;
		color: var(--acc);
		font-size: 0.6rem;
		letter-spacing: 0.14em;
	}
	.alert small {
		color: #ff7a7a;
	}
	.who {
		overflow: hidden;
		color: #fff;
		font-size: 1.15rem;
		font-weight: 700;
		line-height: 1.15;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.val {
		color: var(--color-bright);
	}
	.val.ok {
		color: var(--color-green);
	}
	.val.bad,
	.alert .impact {
		color: var(--color-red);
	}
	.data hr {
		width: 100%;
		margin: 0;
		border: 0;
		border-top: 1px solid color-mix(in srgb, var(--acc) 35%, transparent);
	}
	.meter {
		display: grid;
		grid-template-columns: 2.6rem 1fr 2.6rem;
		align-items: center;
		gap: 0.4rem;
		color: var(--color-label);
	}
	.meter b {
		color: var(--color-bright);
		font-weight: 400;
		text-align: right;
	}
	.bar {
		height: 0.24rem;
		background: rgb(255 255 255 / 0.1);
	}
	.bar i {
		display: block;
		height: 100%;
		background: var(--sec);
		box-shadow: var(
			--no-glow,
			0 0 calc(0.4rem * var(--glow))
				color-mix(in srgb, var(--sec) min(100%, 100% * var(--glow)), transparent)
		);
	}
	.impact {
		color: var(--acc);
		letter-spacing: 0.06em;
	}

	/* Carte étroite : la liste part d'abord, puis la fiche passe sous la scène, réduite à l'essentiel. */
	@container (max-width: 56rem) {
		.targets {
			display: none;
		}
	}
	@container (max-width: 34rem) {
		.layout {
			flex-direction: column;
			gap: 0.4rem;
		}
		.stage {
			min-height: 9rem;
		}
		.data {
			width: 100%;
			flex-flow: row wrap;
			align-items: baseline;
			gap: 0.2rem 0.8rem;
			padding: 0.3rem 0.6rem;
			transform: none;
		}
		.data-tab,
		.data small,
		.extra {
			display: none;
		}
		.who {
			font-size: 0.95rem;
		}
	}
</style>
