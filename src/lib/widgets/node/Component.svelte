<script>
	import { barWidth, percent } from '#lib/format.js';
	import CardMenu from '#lib/ui/CardMenu.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import Sparkline from '#lib/ui/Sparkline.svelte';
	import Beat from './Beat.svelte';
	import Level from './Level.svelte';
	import { CPU_VIEWS, RAM_VIEWS, viewsOf } from './views.js';

	/**
	 * @type {{
	 *   data: any,
	 *   status: 'ok' | 'warn' | 'down' | 'loading',
	 *   options?: { chart?: boolean, disks?: 'all' | 'hottest', cpu?: string, ram?: string },
	 *   source?: 'live' | 'mock',
	 *   onviews?: (views: { cpu: string, ram: string }) => Promise<string>
	 * }}
	 */
	let { data, status, options = {}, source, onviews } = $props();

	const menuId = $props.id();
	const views = $derived(viewsOf(options));
	let busy = $state(false);
	let problem = $state('');

	/** Le CPU et la RAM, chacun dans la vue que la carte a choisie. */
	const meters = $derived(
		data
			? [
					{
						key: 'cpu',
						label: 'cpu',
						value: data.cpu,
						color: 'var(--acc)',
						detail: null,
						view: views.cpu
					},
					{
						key: 'ram',
						label: 'ram',
						value: data.ram,
						color: 'var(--sec)',
						detail: data.ramDetail ?? null,
						view: views.ram
					}
				]
			: []
	);
	const rings = $derived(meters.filter((meter) => meter.view === 'ring'));
	const traces = $derived(meters.filter((meter) => meter.view !== 'ring'));
	/** Le plafond de la RAM, pour sa vue en niveau : « 32 Go » dans « 17,6 / 32 Go ». */
	const ceiling = $derived(
		String(data?.ramDetail ?? '')
			.split('/')[1]
			?.trim() ?? ''
	);

	/**
	 * @param {Event} event
	 * @param {'cpu' | 'ram'} which
	 * @param {string} view
	 */
	async function choose(event, which, view) {
		// Après l'attente, l'événement ne connaît plus son bouton : on retient le menu tout de suite.
		const menu = /** @type {HTMLElement | null} */ (
			/** @type {HTMLElement} */ (event.currentTarget).closest('[popover]')
		);
		if (!onviews || view === views[which]) return;
		busy = true;
		problem = (await onviews({ ...views, [which]: view })) ?? '';
		busy = false;
		if (!problem) menu?.hidePopover();
	}

	/** Rayon de l'anneau dans son repère de 100 : milieu du trait de 8,5 (voir `.arc circle`). */
	const RING_RADIUS = 45.75;

	/**
	 * Les mesures sous les anneaux. Quand la source donne chaque disque (Unraid), ils suivent les
	 * températures : une courbe par disque, ou seulement le plus chaud avec `disks: hottest`.
	 */
	const metrics = $derived.by(() => {
		const disks = /** @type {any[]} */ (data?.disks ?? []);
		if (!disks.length) return data?.metrics ?? [];
		const hottest = disks.reduce((best, disk) =>
			(disk.temp ?? -1) > (best.temp ?? -1) ? disk : best
		);
		const shown = options.disks === 'hottest' ? [{ ...hottest, label: 'disque + chaud' }] : disks;
		const temps = data.metrics.filter((/** @type {any} */ metric) => metric.temp);
		const others = data.metrics.filter((/** @type {any} */ metric) => !metric.temp);
		return [...temps, ...shown, ...others];
	});
</script>

<!-- Le type de carte et sa source ; le nom de la machine vient juste dessous. -->
<Panel tag="HYPERVISEUR" source={data?.source} {status} hasData={!!data} class="node-card">
	{#snippet tagAction()}
		{#if onviews}
			<CardMenu id="{menuId}-views" label="VUES" title="Vues du CPU et de la RAM de cette carte">
				{#each [{ key: /** @type {const} */ ('cpu'), title: 'CPU', list: CPU_VIEWS }, { key: /** @type {const} */ ('ram'), title: 'RAM', list: RAM_VIEWS }] as group (group.key)}
					<span class="cw-label views-title">{group.title}</span>
					{#each group.list as view (view.id)}
						<button
							type="button"
							class="cw-card-action text-left"
							aria-pressed={views[group.key] === view.id}
							disabled={busy}
							onclick={(e) => choose(e, group.key, view.id)}>{view.label}</button
						>
					{/each}
				{/each}
				{#if problem}<p class="views-error font-mono" role="alert">{problem}</p>{/if}
			</CardMenu>
		{/if}
	{/snippet}
	{#snippet aside()}
		<!-- L'état et sa durée l'un sous l'autre : la mention tient à côté de l'étiquette. -->
		<span class="online font-mono text-[.7rem] text-green">
			<span class="flex items-center gap-1.5">
				<span class="cw-dot"></span>{source === 'mock' ? 'DÉMO' : 'ONLINE'}
			</span>
			<span>{data.uptime}</span>
		</span>
	{/snippet}

	<!-- Le nom et sa fiche sur une ligne quand la place le permet, l'une sous l'autre sinon. -->
	<div class="flex flex-wrap items-baseline gap-x-3" data-search>
		<h3 class="m-0 text-xl font-bold tracking-[.12em] text-bright">{data.name}</h3>
		<p class="cw-label m-0">{data.spec}</p>
	</div>

	<!-- Deux anneaux côte à côte, comme toujours ; une vue en trait prend la place qui reste, à côté d'un
	     anneau quand la carte est large, en dessous sinon. -->
	<div class="meters" class:paired={rings.length === 2}>
		{#if rings.length}
			<div class="rings flex justify-around py-1">
				{#each rings as ring (ring.key)}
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
								<!-- Les gigaoctets dans l'anneau : une barre de RAM en dessous ne dirait rien de plus. -->
								{#if ring.detail}<div class="gauge-detail font-mono">{ring.detail}</div>{/if}
							</div>
						</div>
					</div>
				{/each}
			</div>
		{/if}
		{#each traces as meter (meter.key)}
			<div class="trace" data-search>
				<div class="trace-head">
					<span class="cw-label">{meter.label}</span>
					{#if meter.detail}<span class="trace-detail font-mono">{meter.detail}</span>{/if}
					<span
						class="trace-value font-mono"
						class:cw-warn-text={(meter.value ?? 0) >= 90}
						style="color:{(meter.value ?? 0) >= 90 ? 'var(--color-warn)' : meter.color}"
						>{percent(meter.value)}</span
					>
				</div>
				<div class="trace-plot">
					{#if meter.view === 'beat'}
						<Beat value={meter.value} />
					{:else}
						<Level value={meter.value} history={data.ramHistory ?? []} {ceiling} />
					{/if}
				</div>
			</div>
		{/each}
	</div>

	<div class="grid grid-cols-2 gap-x-4 gap-y-2.5">
		{#each metrics as metric (metric.label)}
			<!-- La courbe ou la barre tombe en bas de sa case : un libellé sur deux lignes ne décale rien. -->
			<div class="flex flex-col" data-search>
				<div class="flex items-center justify-between gap-2">
					<span class="cw-label">{metric.label}</span>
					<span
						class="font-mono text-[.8rem] whitespace-nowrap {metric.warn
							? 'cw-warn-text'
							: 'text-bright'}">{metric.value}</span
					>
				</div>
				{#if options.chart && metric.history}
					<div class="node-metric-bar mt-auto pt-1">
						<Sparkline
							values={metric.history}
							color={metric.warn ? 'var(--color-warn)' : metric.color}
							alert={metric.warn}
						/>
					</div>
				{:else}
					<div class="node-metric-bar mt-auto pt-1.5">
						<div
							class="cw-seg"
							class:cw-seg-alert={metric.warn}
							style="--c:{metric.warn ? 'var(--color-warn)' : metric.color}"
						>
							<div style="width:{barWidth(metric.pct)}"></div>
						</div>
					</div>
				{/if}
			</div>
		{/each}
	</div>

	<!-- Chaque mesure reste d'un bloc : faute de place, la seconde passe à la ligne, jamais une moitié d'unité. -->
	<div
		class="node-foot flex flex-wrap items-center justify-between gap-x-3 gap-y-1 font-mono text-data"
		data-search
	>
		<span class="whitespace-nowrap text-bright">{data.net}</span>
		<span class="ml-auto whitespace-nowrap text-label">{data.pressure}</span>
	</div>
</Panel>

<style>
	.views-title {
		padding: 0.35rem 0.5rem 0.1rem;
	}
	.views-error {
		max-width: 16rem;
		margin: 0.3rem 0.5rem;
		font-size: 0.7rem;
		color: var(--color-red);
	}
	.meters {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.75rem 1rem;
	}
	.meters > .rings {
		flex: 1 1 auto;
	}
	/* Un anneau seul ne s'étale pas : il laisse la largeur à la vue en trait. */
	.meters:not(.paired) > .rings {
		flex: 0 0 auto;
	}
	.trace {
		flex: 1 1 14rem;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}
	.trace-head {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 0.6rem;
	}
	.trace-detail {
		font-size: 0.75rem;
		color: var(--color-bright);
	}
	.trace-value {
		margin-left: auto;
		font-size: 1.5rem;
		line-height: 1;
		font-variant-numeric: tabular-nums;
		text-shadow: var(--no-glow, 0 0 0.7rem color-mix(in srgb, currentColor 45%, transparent));
	}
	.trace-plot {
		height: 4.25rem;
	}
	.online {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		line-height: 1.1;
		white-space: nowrap;
	}
	/* Taille relative à l'anneau, qui est son conteneur : elle tient dedans à toutes les tailles. */
	.gauge-detail {
		margin-top: 0.1rem;
		color: var(--color-bright);
		font-size: clamp(0.5rem, 10cqi, 0.8rem);
		line-height: 1.1;
		white-space: nowrap;
	}
	.gauge {
		position: relative;
		display: grid;
		place-items: center;
		width: 7rem;
		height: 7rem;
		border-radius: 50%;
		container: gauge / inline-size;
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
	/* Hauteur imposée : les anneaux prennent la place que le reste laisse, et rétrécissent avant que
	   la carte ne défile. Les écarts se resserrent un peu. */
	/* Carte basse : tout se resserre avant que la carte ne défile. Le chiffre de chaque vue en trait
	   rapetisse ; les mesures du dessous gardent leur valeur et perdent leur courbe ou leur barre. */
	@container card (max-height: 26rem) {
		:global(.node-card) {
			gap: 0.4rem;
		}
		.trace-value {
			font-size: 1.15rem;
		}
		/* Plus précis que la règle de la hauteur imposée, plus bas dans le fichier : celle-ci l'emporte. */
		.meters .trace-plot {
			min-height: 1.75rem;
		}
		.node-metric-bar {
			display: none;
		}
		.node-foot {
			font-size: 0.7rem;
		}
	}
	@container card (min-height: 1px) {
		:global(.node-card) {
			gap: 0.5rem;
		}
		.meters {
			flex: 1 1 0;
			min-height: 4.4rem;
			align-items: stretch;
		}
		/* Une vue en trait ne rétrécit pas sous sa tête et son tracé : la carte défile plutôt qu'elle ne
		   les écrase sur les mesures du dessous. */
		.meters:has(.trace) {
			min-height: min-content;
		}
		.rings {
			min-height: 4.4rem;
			container-type: size;
			align-items: center;
		}
		.gauge {
			width: clamp(4.2rem, min(100cqh, 40cqw), 16rem);
			height: clamp(4.2rem, min(100cqh, 40cqw), 16rem);
		}
		/* Un anneau seul, à côté d'une vue en trait : sa propre case, et il la remplit. */
		.meters:not(.paired) > .rings {
			flex: 0 0 min(42%, 16rem);
		}
		.meters:not(.paired) .gauge {
			width: clamp(4.2rem, min(100cqh, 100cqw), 16rem);
			height: clamp(4.2rem, min(100cqh, 100cqw), 16rem);
		}
		.trace-plot {
			flex: 1 1 0;
			height: auto;
			min-height: 2.5rem;
		}
		.gauge-in {
			width: 83%;
			height: 83%;
		}
		.gauge-value {
			font-size: clamp(0.95rem, 23cqi, 3.4rem);
		}
	}
</style>
