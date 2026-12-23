<script>
	import { barWidth, percent, recentMean } from '#lib/format.js';
	import { t } from '#lib/i18n/t.js';
	import CardGear from '#lib/ui/CardGear.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import Sparkline from '#lib/ui/Sparkline.svelte';
	import Beat from './Beat.svelte';
	import Level from './Level.svelte';
	import Matrix from './Matrix.svelte';
	import RackView from './RackView.svelte';
	import Ridges from './Ridges.svelte';
	import Scope from './Scope.svelte';
	import Top from './Top.svelte';
	import { CARD_FIELDS, hiddenOf } from '../fields.js';
	import { viewsOf } from './views.js';

	/**
	 * @type {{
	 *   data: any,
	 *   status: 'ok' | 'warn' | 'down' | 'loading',
	 *   options?: { chart?: boolean, disks?: 'all' | 'hottest', cpu?: string, ram?: string, stacked?: boolean, hide?: string[], order?: string[] },
	 *   source?: 'live' | 'mock',
	 *   onviews?: (views: Record<string, string | boolean | string[]>) => Promise<string>,
	 *   onhide?: (hide: string[]) => Promise<string>,
	 *   onoff?: (id: string, on?: boolean) => Promise<string | null>
	 * }}
	 */
	let { data, status, options = {}, source, onviews, onhide, onoff } = $props();
	const hidden = $derived(hiddenOf('node', options.hide));
	/** Le remplissage de chaque disque entier (Proxmox), sauf si la carte le masque. */
	const drives = $derived(hidden.has('drives') ? [] : /** @type {any[]} */ (data?.drives ?? []));

	const views = $derived(viewsOf(options));

	/** Les réglages de la carte, dans sa roue crantée : chaque groupe et ses valeurs. */
	const SETTINGS = [
		{
			key: 'metrics',
			label: t('Mesures'),
			options: [
				['bars', t('barres')],
				['chart', t('graphiques')]
			]
		},
		{
			key: 'cpu',
			label: 'CPU',
			options: [
				['ring', t('anneau')],
				['beat', t('battement')],
				['scope', t('oscilloscope')],
				['ridges', t('crêtes')]
			]
		},
		{
			key: 'ram',
			label: 'RAM',
			options: [
				['ring', t('anneau')],
				['level', t('niveau')],
				['matrix', t('matrice')]
			]
		}
	];
	const menuId = $props.id();
	/** La valeur montrée de chaque réglage : celle de la carte, ou le défaut. */
	const current = $derived(
		/** @type {Record<string, string | boolean>} */ ({
			metrics: options.chart ? 'chart' : 'bars',
			cpu: views.cpu,
			ram: views.ram,
			stacked: !!options.stacked
		})
	);
	let busy = $state(false);
	let problem = $state('');
	let reorder = $state(false);
	let draftOrder = $state(/** @type {string[] | null} */ (null));

	/** Vue baie rack + cluster quand plusieurs sources sont cochées, ou qu'un Proxmox appartient à un cluster. */
	const rack = $derived.by(() => {
		if (!data) return null;
		if (data.multi && Array.isArray(data.nodes)) {
			return {
				clusters: /** @type {any[]} */ (data.clusters ?? []),
				nodes: /** @type {any[]} */ (data.nodes),
				onlineCount: Number(data.onlineCount ?? 0),
				totalCount: Number(data.totalCount ?? data.nodes.length),
				quorumLost: Boolean(data.quorumLost)
			};
		}
		if (data.cluster?.nodes?.length > 1) {
			const c = data.cluster;
			const localName = String(data.name ?? '').toUpperCase();
			const tempMetric = (data.metrics ?? []).find(
				(/** @type {any} */ m) => typeof m?.value === 'string' && /°\s*C/i.test(m.value)
			);
			const localTemp = tempMetric
				? Number.parseFloat(String(tempMetric.value).replace(',', '.'))
				: null;
			const nodes = c.nodes.map((/** @type {any} */ cn) => {
				const isLocal = cn.name === localName;
				const cpu = cn.online ? (isLocal ? (data.cpu ?? cn.cpu) : cn.cpu) : 0;
				const ram = cn.online ? (isLocal ? (data.ram ?? cn.ram) : cn.ram) : 0;
				const temp =
					isLocal && Number.isFinite(localTemp)
						? Math.round(/** @type {number} */ (localTemp))
						: null;
				return {
					id: cn.id,
					source: data.source ?? '',
					name: cn.name,
					kind: 'CLUSTER',
					spec: isLocal ? (data.spec ?? '') : 'Proxmox VE',
					status: !cn.online
						? 'down'
						: cpu >= 85 || ram >= 85 || (temp !== null && temp >= 80)
							? 'warn'
							: 'ok',
					cpu,
					ram,
					ramDetail: (isLocal ? data.ramDetail : null) ?? cn.ramDetail ?? null,
					temp,
					load: null,
					uptime: (isLocal ? data.uptime : null) ?? cn.uptime ?? null,
					guests: cn.guests ?? null,
					disk: null,
					net: isLocal ? (data.net ?? null) : null,
					top: false,
					href: isLocal ? (data.href ?? null) : null,
					cluster: c.name,
					ha: cn.ha ?? []
				};
			});
			return {
				clusters: [c],
				nodes,
				onlineCount: nodes.filter((/** @type {any} */ n) => n.status !== 'down').length,
				totalCount: nodes.length,
				quorumLost: !c.quorate
			};
		}
		return null;
	});

	const rackOrder = $derived(draftOrder ?? (Array.isArray(options.order) ? options.order : []));

	async function toggleReorder() {
		if (!onviews || busy) return;
		if (!reorder) {
			draftOrder = rackOrder.length
				? [...rackOrder]
				: (rack?.nodes.map((/** @type {any} */ n) => n.id) ?? []);
			reorder = true;
			return;
		}
		const next = draftOrder ?? [];
		busy = true;
		problem = (await onviews({ order: next })) ?? '';
		busy = false;
		if (!problem) {
			reorder = false;
			draftOrder = null;
		}
	}

	/**
	 * @param {string} key
	 * @param {string | boolean} value
	 */
	async function choose(key, value) {
		if (!onviews || busy || current[key] === value) return;
		busy = true;
		problem = (await onviews({ [key]: value })) ?? '';
		busy = false;
	}

	/** Le cœur le plus chargé, pour les vues par cœur : « c3 max 41 % ». */
	const busiest = $derived.by(() => {
		const cores = /** @type {number[] | null} */ (data?.cores ?? null);
		// Les crêtes écrivent la charge de chaque cœur à côté de son nom : rien à répéter en tête.
		if (!cores?.length || views.cpu !== 'scope') return null;
		const top = cores.indexOf(Math.max(...cores));
		return `c${top} max ${Math.round(cores[top])} %`;
	});

	/** Le CPU et la RAM, chacun dans la vue que la carte a choisie. */
	const meters = $derived(
		data
			? [
					{
						key: 'cpu',
						label: 'cpu',
						value: data.cpu,
						color: 'var(--acc)',
						detail: busiest,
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
		const shown =
			options.disks === 'hottest' ? [{ ...hottest, label: t('disque + chaud') }] : disks;
		const temps = data.metrics.filter((/** @type {any} */ metric) => metric.temp);
		const others = data.metrics.filter((/** @type {any} */ metric) => !metric.temp);
		return [...temps, ...shown, ...others];
	});
</script>

{#snippet settings()}
	{#if rack && onviews}
		<button
			type="button"
			class="cw-card-action font-mono"
			class:is-on={reorder}
			disabled={busy}
			onclick={toggleReorder}
		>
			{reorder ? t('VALIDER') : t('ORDRE')}
		</button>
	{/if}
	<CardGear
		title={t('Hyperviseur')}
		fields={rack ? [] : CARD_FIELDS.node}
		{hidden}
		onhide={rack ? undefined : onhide}
		{problem}
	>
		{#if rack}
			{#if onviews && options.order?.length}
				<button
					type="button"
					class="reset-order font-mono"
					disabled={busy}
					onclick={async () => {
						if (!onviews || busy) return;
						busy = true;
						problem = (await onviews({ order: [] })) ?? '';
						busy = false;
						reorder = false;
						draftOrder = null;
					}}
				>
					{t('Réinitialiser l’ordre')}
				</button>
			{/if}
		{:else}
			{#each SETTINGS as setting (setting.key)}
				<fieldset class="field row wide" disabled={busy}>
					<legend>{setting.label}</legend>
					<div class="segments">
						{#each setting.options as [value, text] (value)}
							<label class="segment">
								<input
									class="sr-only"
									type="radio"
									name="{menuId}-{setting.key}"
									{value}
									checked={current[setting.key] === value}
									onchange={() => choose(setting.key, value)}
								/>
								<span class="font-mono">{text}</span>
							</label>
						{/each}
					</div>
				</fieldset>
			{/each}
			<label class="toggle wide">
				<input
					type="checkbox"
					checked={!!current.stacked}
					disabled={busy}
					onchange={(e) => choose('stacked', e.currentTarget.checked)}
				/>
				<span>{t('CPU et RAM l’un sous l’autre')}</span>
			</label>
		{/if}
	</CardGear>
{/snippet}

{#snippet singleAside()}
	<!-- L'état et sa durée l'un sous l'autre : la mention tient à côté de l'étiquette. -->
	<span class="online font-mono text-[.7rem] text-green">
		<span class="flex items-center gap-1.5">
			<span class="cw-dot"></span>{source === 'mock' ? t('DÉMO') : 'ONLINE'}
		</span>
		<span>{data.uptime}</span>
	</span>
{/snippet}

<!-- Le type de carte et sa source ; le nom de la machine vient juste dessous. -->
<Panel
	tag={t('HYPERVISEUR')}
	source={data?.source}
	status={rack?.quorumLost ? 'down' : status}
	hasData={!!data}
	class="node-card"
	tagAction={onviews || (!rack && onhide) ? settings : undefined}
	aside={rack ? undefined : singleAside}
>
	{#if rack}
		<RackView
			clusters={rack.clusters}
			nodes={rack.nodes}
			order={rackOrder}
			{reorder}
			{source}
			{onoff}
			onorderchange={(next) => (draftOrder = next)}
		/>
	{:else}
		<!-- Le nom, et sa fiche toujours dessous : deux hyperviseurs côte à côte gardent leurs vues alignées. -->
		<div class="flex flex-col gap-0.5" data-search>
			<div class="flex items-baseline justify-between gap-3">
				<h3 class="m-0 text-xl font-bold tracking-[.12em] text-bright">{data.name}</h3>
				<!-- Glances connaît les processus de la machine : le TOP s'ouvre dans une fenêtre. -->
				{#if data.top && data.source && source !== 'mock'}<Top
						source={data.source}
						name={data.name}
					/>{/if}
			</div>
			{#if !hidden.has('spec')}<p class="cw-label m-0">{data.spec}</p>{/if}
		</div>

		<!-- Deux anneaux côte à côte, comme toujours ; une vue en trait prend la place qui reste, à côté d'un
	     anneau quand la carte est large, en dessous sinon. -->
		<!-- `data-stretch` : en mode édition, la place qu'elles prennent au-delà de leur minimum compte comme libre. -->
		<div
			class="meters"
			class:paired={rings.length === 2}
			class:stacked={options.stacked}
			data-stretch
		>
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
				<div class="trace" class:over={meter.view === 'ridges'} data-search>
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
					<div
						class="trace-plot"
						class:tall={meter.view === 'ridges' || meter.view === 'matrix'}
						class:ridges-plot={meter.view === 'ridges'}
						class:matrix-plot={meter.view === 'matrix'}
					>
						{#if meter.view === 'beat'}
							<Beat value={meter.value} />
						{:else if meter.view === 'scope'}
							<Scope value={meter.value} cores={data.cores} />
						{:else if meter.view === 'ridges'}
							<Ridges
								value={meter.value}
								cores={data.cores}
								history={data.loadHistory}
								source={data.source}
							/>
						{:else if meter.view === 'matrix'}
							<Matrix value={meter.value} parts={data.ramParts} />
						{:else}
							<Level value={meter.value} history={data.ramHistory ?? []} {ceiling} />
						{/if}
					</div>
				</div>
			{/each}
		</div>

		{#if !hidden.has('metrics') || drives.length}
			<div class="grid grid-cols-2 gap-x-4 gap-y-2.5">
				{#each hidden.has('metrics') ? [] : metrics as metric (metric.label)}
					<!-- Une température dit aussi sa moyenne sur 5 min : une pointe d'un instant se lit pour ce qu'elle est. -->
					{@const mean = String(metric.value).endsWith('°C') ? recentMean(metric.history) : null}
					<!-- La courbe ou la barre tombe en bas de sa case : un libellé sur deux lignes ne décale rien. -->
					<div class="flex flex-col" data-search>
						<div class="flex flex-wrap items-baseline justify-between gap-x-2">
							<span class="cw-label">{metric.label}</span>
							<span class="font-mono whitespace-nowrap">
								<span class="text-[.8rem] {metric.warn ? 'cw-warn-text' : 'text-bright'}"
									>{metric.value}</span
								>{#if mean}<span class="node-mean" title={t('Moyenne sur 5 minutes')}
										><span class="sr-only">{t(', moyenne sur 5 minutes ')}</span><span
											aria-hidden="true">&nbsp;· 5 min&nbsp;</span
										>{mean}</span
									>{/if}
							</span>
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
				{#if drives.length}
					<!-- Les disques entiers, pas leurs partitions : un nom, une barre fine, un pourcentage par ligne. -->
					<div class="flex flex-col gap-1" data-search>
						<span class="cw-label">{t('disques')}</span>
						{#each drives as drive (drive.name)}
							{@const color = drive.warn ? 'var(--color-warn)' : 'var(--color-violet)'}
							<div class="drive font-mono">
								<span class="drive-name">{drive.name}</span>
								<div class="node-metric-bar">
									<div class="cw-seg" class:cw-seg-alert={drive.warn} style="--c:{color}">
										<div style="width:{barWidth(drive.pct)}"></div>
									</div>
								</div>
								<span class="drive-pct {drive.warn ? 'cw-warn-text' : 'text-bright'}"
									>{percent(drive.pct)}</span
								>
							</div>
						{/each}
					</div>
				{/if}
			</div>
		{/if}

		{#if !hidden.has('foot')}
			<!-- Chaque mesure reste d'un bloc : faute de place, la seconde passe à la ligne, jamais une moitié d'unité. -->
			<div
				class="node-foot flex flex-wrap items-center justify-between gap-x-3 gap-y-1 font-mono text-data"
				data-search
			>
				<span class="whitespace-nowrap text-bright">{data.net}</span>
				<span class="ml-auto whitespace-nowrap text-label">{data.pressure}</span>
			</div>
		{/if}
	{/if}
</Panel>

<style>
	.reset-order {
		width: 100%;
		padding: 0.32rem 0.5rem;
		font-size: 0.66rem;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--color-text);
		background: rgb(255 255 255 / 0.03);
		border: 1px solid var(--color-line);
		cursor: pointer;
	}
	.reset-order:hover {
		color: var(--acc);
		border-color: var(--acc);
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
	/* Assez étroite pour tenir à côté d'un anneau seul : la carte ne garde pas une moitié vide. */
	.trace {
		flex: 1 1 9rem;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}
	/* L'un sous l'autre : chaque vue en trait prend toute la largeur. */
	.meters.stacked > .trace {
		flex-basis: 100%;
	}
	/* Les crêtes gardent leur haut libre pour le pic de la ligne du fond : la tête s'y pose, plutôt que
	   de laisser deux vides l'un sous l'autre. */
	.trace.over > .trace-head {
		position: relative;
		z-index: 1;
	}
	.trace.over > .trace-plot {
		margin-top: -1.25rem;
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
	/* Une ligne par cœur, ou une matrice et sa légende : il leur faut plus de hauteur. */
	.trace-plot.tall {
		height: 7rem;
	}
	/* Rien ici ne défile en largeur : tout passe à la ligne. Sous une mise à l'échelle d'écran (125 %,
	   150 %), un arrondi d'un pixel suffisait à faire apparaître une barre de défilement horizontale. */
	:global(.node-card .panel-body) {
		overflow-x: hidden;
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
	/* Une vue en trait (battement, niveau, oscilloscope, crêtes) demande une case de plus que les
	   anneaux pour sa forme ample : à 18 cases, elle défilait entre deux formes qui tenaient. */
	@container card (max-height: 27rem) {
		:global(.node-card:has(.trace)) {
			gap: 0.4rem;
		}
		.trace-value {
			font-size: 1.15rem;
		}
		.meters .trace-plot {
			min-height: 1.75rem;
		}
		:global(.node-card:has(.trace)) .node-metric-bar {
			display: none;
		}
		:global(.node-card:has(.trace)) .node-foot {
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
			flex: 0 0 min(36%, 11rem);
		}
		.meters:not(.paired) .gauge {
			width: clamp(4.2rem, min(100cqh, 100cqw), 11rem);
			height: clamp(4.2rem, min(100cqh, 100cqw), 11rem);
		}
		.trace-plot {
			flex: 1 1 0;
			height: auto;
			min-height: 2.5rem;
		}
		/* Une ligne par cœur : en dessous, le relief ne se lit plus. La carte grandit plutôt. */
		.meters .trace-plot.ridges-plot {
			min-height: 6rem;
		}
		/* La matrice ne descend pas sous ses cases et sa légende : en dessous, la légende passait sur les
		   mesures. La carte défile, ou grandit en édition. */
		.meters .trace-plot.matrix-plot {
			min-height: min-content;
		}
		.gauge-in {
			width: 83%;
			height: 83%;
		}
		.gauge-value {
			font-size: clamp(0.95rem, 23cqi, 3.4rem);
		}
	}
	/* Carte courte, crêtes et matrice se condensent (après la règle du dessus, qu'elles remplacent) :
	   d'abord un relief plus bas et une matrice sans légende, puis plus de tracé, la tête garde le chiffre. */
	/* Seuils mesurés au banc : en dessous, la forme ample défilait (crêtes à 19 cases, matrice à 21). */
	@container card (max-height: 28.5rem) {
		.meters .trace-plot.ridges-plot {
			min-height: 3.5rem;
		}
	}
	@container card (max-height: 31.5rem) {
		.matrix-plot :global(.readout) {
			display: none;
		}
	}
	/* À côté d'un anneau, le tracé a moins de largeur et ne tient plus à 16 cases ; côte à côte, si. */
	@container card (max-height: 23.5rem) {
		.meters:not(.paired) .trace-plot.ridges-plot,
		.meters:not(.paired) .trace-plot.matrix-plot {
			display: none;
		}
	}
	@container card (max-height: 22rem) {
		.meters .trace-plot.ridges-plot,
		.meters .trace-plot.matrix-plot {
			display: none;
		}
	}
	/* L'un sous l'autre, les deux tracés s'additionnent : ils se condensent plus tôt. */
	@container card (max-height: 31rem) {
		.meters.stacked .trace-plot.ridges-plot {
			min-height: 3.5rem;
		}
		.meters.stacked .matrix-plot :global(.readout) {
			display: none;
		}
	}
	@container card (max-height: 22rem) {
		.meters.stacked .trace-plot.ridges-plot,
		.meters.stacked .trace-plot.matrix-plot {
			display: none;
		}
	}
	.drive {
		display: grid;
		grid-template-columns: auto 1fr auto;
		align-items: center;
		gap: 0.5rem;
	}
	.drive-name {
		color: var(--color-label);
		font-size: 0.75rem;
	}
	/* Carte basse, la barre disparaît : le pourcentage reste au bout de la ligne. */
	.drive-pct {
		justify-self: end;
		font-size: 0.8rem;
	}
	.node-mean {
		color: var(--color-label);
		font-size: 0.66rem;
	}
</style>
