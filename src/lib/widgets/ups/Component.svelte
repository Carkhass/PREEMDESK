<script>
	import { isHidden } from '#lib/fx/hidden.js';
	import { t } from '#lib/i18n/t.js';
	import { UPS_RANGES, runtimeLabel } from '#lib/providers/nut.js';
	import CardGear from '#lib/ui/CardGear.svelte';
	import CardMenu from '#lib/ui/CardMenu.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import { onMount } from 'svelte';
	import { CARD_FIELDS, hiddenOf } from '../fields.js';
	import Arc from './Arc.svelte';

	/**
	 * @type {{
	 *   data: any,
	 *   status: 'ok' | 'warn' | 'down' | 'loading',
	 *   options?: { range?: number, hide?: string[] },
	 *   onrange?: (range: number | null) => Promise<string>,
	 *   onhide?: (hide: string[]) => Promise<string>
	 * }}
	 */
	let { data, status, options = {}, onrange, onhide } = $props();
	const hidden = $derived(hiddenOf('ups', options.hide));

	const uid = $props.id();
	/** La durée de la courbe, en heures : celle de la carte, 1 h sinon. */
	const range = $derived(UPS_RANGES.includes(options.range ?? 1) ? (options.range ?? 1) : 1);
	/** @type {Record<number, { label: string, axis: string, words: string }>} */
	const RANGE_LABELS = {
		1: {
			get label() {
				return t('1 H');
			},
			get axis() {
				return t('−1 h');
			},
			get words() {
				return t('de la dernière heure');
			}
		},
		6: {
			get label() {
				return t('6 H');
			},
			get axis() {
				return t('−6 h');
			},
			get words() {
				return t('des 6 dernières heures');
			}
		},
		24: {
			get label() {
				return t('24 H');
			},
			get axis() {
				return t('−24 h');
			},
			get words() {
				return t('des dernières 24 h');
			}
		},
		168: {
			get label() {
				return t('7 J');
			},
			get axis() {
				return t('−7 j');
			},
			get words() {
				return t('des 7 derniers jours');
			}
		},
		720: {
			get label() {
				return t('30 J');
			},
			get axis() {
				return t('−30 j');
			},
			get words() {
				return t('des 30 derniers jours');
			}
		},
		8760: {
			get label() {
				return t('1 AN');
			},
			get axis() {
				return t('−1 an');
			},
			get words() {
				return t('de la dernière année');
			}
		}
	};
	let rangeProblem = $state('');
	/**
	 * Le menu se ferme au choix, comme la durée de Ressources ; un refus d'écrire s'y affiche.
	 * @param {MouseEvent} event
	 * @param {number} value
	 */
	async function chooseRange(event, value) {
		const menu = /** @type {HTMLElement} */ (event.currentTarget).closest('[popover]');
		if (!onrange || value === range) return /** @type {HTMLElement} */ (menu)?.hidePopover();
		rangeProblem = (await onrange(value === 1 ? null : value)) ?? '';
		if (!rangeProblem) /** @type {HTMLElement} */ (menu)?.hidePopover();
	}
	/** Depuis quand l'onduleur est relevé, en mots : « 12 min », « 3 h », « 5 j ». @param {number} seconds */
	const ageOf = (seconds) =>
		seconds < 3600
			? `${Math.max(1, Math.round(seconds / 60))} min`
			: seconds < 86400
				? `${Math.round(seconds / 3600)} h`
				: t('{days} j', { days: Math.round(seconds / 86400) });

	/** Dix éléments de batterie : assez pour lire la charge d'un coup d'œil. */
	const CELLS = 10;

	/** @type {Record<string, { label: string, color: string }>} */
	const STATES = {
		line: {
			get label() {
				return t('SECTEUR');
			},
			color: 'var(--color-green)'
		},
		battery: {
			get label() {
				return t('SUR BATTERIE');
			},
			color: 'var(--color-warn)'
		},
		low: {
			get label() {
				return t('BATTERIE FAIBLE');
			},
			color: 'var(--color-red)'
		},
		off: {
			get label() {
				return t('ÉTEINT');
			},
			color: 'var(--color-label)'
		},
		unknown: {
			get label() {
				return t('INCONNU');
			},
			color: 'var(--color-label)'
		}
	};

	const upses = $derived(/** @type {any[]} */ (data?.ups ?? []));
	/** L'état le plus grave en tête de carte : une coupure se voit sans lire le détail. */
	const worst = $derived(
		['low', 'battery', 'off', 'line', 'unknown']
			.map((state) => upses.find((ups) => ups.state === state))
			.find(Boolean)
	);

	/** Une coupure qui dure grésille de temps en temps ; plus vite quand la batterie est faible. */
	const CRACKLE_MS = { battery: 3600, low: 1800 };

	/** @type {HTMLElement | undefined} */
	let list = $state();
	/** @type {Record<string, Arc>} */
	const arcs = $state({});
	/** Le dernier état vu de chaque onduleur : le passage sur batterie, ou son retour, fait jaillir l'arc. */
	/** @type {Map<string, string>} */
	const seen = new Map();

	/** Les réglages des animations, le mode léger et le mouvement réduit coupent l'arc. */
	const moving = () =>
		!isHidden(list) &&
		!list?.closest('.still') &&
		!matchMedia('(prefers-reduced-motion: reduce)').matches;

	/** @param {'burst' | 'crackle'} kind @param {string} [name] Un onduleur, sinon tous. */
	function spark(kind, name) {
		if (!moving()) return;
		for (const [key, arc] of Object.entries(arcs)) if (!name || key === name) arc?.fire(kind);
	}

	$effect(() => {
		for (const ups of upses) {
			const powered =
				ups.state === 'line' ? 'line' : ups.state === 'battery' || ups.state === 'low' ? 'cut' : '';
			const before = seen.get(ups.name);
			seen.set(ups.name, powered);
			if (before && powered && before !== powered) spark('burst', ups.name);
		}
	});

	// Le grésillement, tant que dure la coupure.
	$effect(() => {
		const cut =
			upses.find((ups) => ups.state === 'low') ?? upses.find((ups) => ups.state === 'battery');
		if (!cut) return;
		const timer = setInterval(
			() => spark('crackle', cut.name),
			CRACKLE_MS[/** @type {'battery' | 'low'} */ (cut.state)]
		);
		return () => clearInterval(timer);
	});

	// Déposée dans l'éditeur après un déplacement : la carte se rebranche, avec son étincelle.
	onMount(() => {
		/** @param {Event} event */
		const dropped = (event) => {
			const element = /** @type {CustomEvent<{ element: HTMLElement }>} */ (event).detail?.element;
			if (list && element?.contains(list)) spark('burst');
		};
		addEventListener('preemdesk:card-drop', dropped);
		return () => removeEventListener('preemdesk:card-drop', dropped);
	});

	/** @param {number | null} value @param {number} [digits] */
	const fixed = (value, digits = 0) => (value === null ? '—' : value.toFixed(digits));

	/** Le repère du tracé : 100 de large, le haut et le bas gardent un peu d'air pour les étiquettes. */
	const PLOT = { width: 100, top: 14, bottom: 86 };

	/**
	 * La courbe de consommation : ses points, la part de l'heure encore sans relevé, ses extrêmes.
	 * @param {any} ups
	 */
	function trendOf(ups) {
		/** @type {(number | null)[]} */
		const values = ups.ranges?.[range] ?? ups.history.power;
		const first = values.findIndex((value) => value !== null);
		const known = /** @type {number[]} */ (values.filter((value) => value !== null));
		if (known.length < 2) return null;
		const min = Math.min(...known);
		const max = Math.max(...known);
		// Une consommation stable reste presque plate : quelques watts ne remplissent pas le graphique.
		const span = Math.max(max - min, max * 0.15, 1);
		const low = Math.max(0, min - (span - (max - min)) / 2);
		const step = PLOT.width / (values.length - 1);
		const y = (/** @type {number} */ value) =>
			PLOT.bottom - ((value - low) / span) * (PLOT.bottom - PLOT.top);
		const points = values
			.flatMap((value, i) =>
				value === null ? [] : [`${(i * step).toFixed(2)},${y(value).toFixed(2)}`]
			)
			.join(' ');
		const startX = first * step;
		return {
			points,
			area: `${startX.toFixed(2)},100 ${points} ${PLOT.width},100`,
			// La part de la durée d'avant le premier relevé, en % de la largeur.
			gap: (startX / PLOT.width) * 100,
			age: ups.since ? ageOf(Date.now() / 1000 - ups.since) : `${values.length - first} min`,
			min: Math.round(min),
			max: Math.round(max),
			unit: ups.trendUnit === 'W' ? 'W' : '%'
		};
	}
</script>

{#snippet actions()}
	{#if onrange && !hidden.has('trend') && upses.some((ups) => ups.ranges)}{@render durations()}{/if}
	{#if onhide}<CardGear title={t('Onduleur')} fields={CARD_FIELDS.ups} {hidden} {onhide} />{/if}
{/snippet}

{#snippet durations()}
	<CardMenu
		id="{uid}-range"
		label={RANGE_LABELS[range].label}
		title={t('Durée de la courbe : {range}', { range: RANGE_LABELS[range].label })}
		onopen={() => (rangeProblem = '')}
	>
		{#each UPS_RANGES as value (value)}
			<button
				type="button"
				class="cw-card-action text-left"
				aria-pressed={value === range}
				onclick={(event) => chooseRange(event, value)}>{RANGE_LABELS[value].label}</button
			>
		{/each}
		{#if rangeProblem}<p class="problem m-0 font-mono text-micro">{rangeProblem}</p>{/if}
	</CardMenu>
{/snippet}

<Panel
	tag={t('ONDULEUR')}
	source={data?.source}
	{status}
	hasData={!!data}
	tagAction={onrange || onhide ? actions : undefined}
>
	{#snippet aside()}
		{#if worst}
			{@const state = STATES[worst.state]}
			<span class="flex items-center gap-1.5 font-mono text-[.7rem]" style="color:{state.color}">
				<span class="cw-dot" style="--dot:{state.color}"></span>{state.label}
			</span>
		{/if}
	{/snippet}

	{#if upses.length}
		<div class="list" bind:this={list}>
			{#each upses as ups (ups.name)}
				{@const state = STATES[ups.state]}
				{@const charge = ups.charge ?? 0}
				{@const alarm = ups.state === 'battery' || ups.state === 'low'}
				{@const trend = trendOf(ups)}
				<article class="ups" style="--c:{state.color}" data-search>
					{#if (upses.length > 1 || ups.model !== ups.name) && !hidden.has('model')}
						<h3 class="cw-label model" class:solo={upses.length === 1}>
							<span class="model-name">{ups.model}</span>
							{#if upses.length > 1}<span style="color:{state.color}">{state.label}</span>{/if}
						</h3>
					{/if}

					<div class="main">
						<!-- La batterie : ses éléments s'allument selon la charge ; sur batterie, elle se vide sous les yeux. -->
						{#if !hidden.has('battery')}
							<div
								class="battery"
								class:alarm
								class:charging={ups.charging && !alarm}
								role="meter"
								aria-label={t('Charge de la batterie')}
								aria-valuemin="0"
								aria-valuemax="100"
								aria-valuenow={ups.charge ?? undefined}
							>
								<div class="cells">
									{#each Array.from({ length: CELLS }, (_, i) => i) as i (i)}
										<span class:on={charge >= ((i + 0.5) * 100) / CELLS}></span>
									{/each}
								</div>
								<span class="cap" aria-hidden="true"></span>
								<Arc bind:this={arcs[ups.name]} />
							</div>
						{/if}
						<div class="figures font-mono">
							<p class="big">
								<span class="value">{fixed(ups.charge)}</span><span class="unit">%</span>
							</p>
							<p class="cw-label">{t('batterie')}</p>
						</div>
						<div class="figures font-mono">
							<p class="big" style:color={alarm ? state.color : undefined}>
								<span class="value">{runtimeLabel(ups.runtime)}</span>
							</p>
							<p class="cw-label">{t('autonomie')}</p>
						</div>
					</div>

					<!-- Une ligne de relevés : la consommation à gauche, les tensions à droite. Ce que l'onduleur
					     ne mesure pas n'est pas affiché : pas de « — V ». -->
					{#if !hidden.has('readout')}
						<dl class="readout font-mono">
							<!-- De la couleur de la courbe : la conso sert aussi de légende au graphique. -->
							<div class="conso">
								<dt class="cw-label">{t('conso')}</dt>
								<dd
									title={ups.estimated
										? t('Déduite de la charge et de la puissance nominale')
										: undefined}
								>
									{#if ups.power !== null}{ups.estimated ? '≈ ' : ''}{ups.power} W{:else}{fixed(
											ups.load
										)} %{/if}
									{#if ups.power !== null && ups.load !== null}<small
											title={t('Part de la puissance de l’onduleur')}>{fixed(ups.load)} %</small
										>{/if}
								</dd>
							</div>
							<div class="volts">
								{#if ups.inputVoltage !== null}
									<div>
										<dt class="cw-label">{t('entrée')}</dt>
										<dd>{fixed(ups.inputVoltage)} V</dd>
									</div>
								{/if}
								{#if ups.outputVoltage !== null}
									<div>
										<dt class="cw-label">{t('sortie')}</dt>
										<dd>{fixed(ups.outputVoltage)} V</dd>
									</div>
								{/if}
								{#if ups.temperature !== null}
									<div>
										<dt class="cw-label">{t('temp')}</dt>
										<dd>{fixed(ups.temperature)} °C</dd>
									</div>
								{/if}
							</div>
						</dl>
					{/if}

					{#if hidden.has('trend')}
						<!-- Courbe masquée : rien à sa place. -->
					{:else if trend}
						<!-- La consommation sur la durée choisie : elle prend toute la hauteur qui reste. -->
						<figure
							class="trend font-mono"
							data-stretch
							aria-label={t('Consommation {words} : de {min} à {max} {unit}', {
								words: RANGE_LABELS[range].words,
								min: trend.min,
								max: trend.max,
								unit: trend.unit
							})}
						>
							<div class="plot">
								{#if trend.gap > 0}
									<div class="pending" style="width:{trend.gap}%">
										{#if trend.gap > 30}<span>{t('relevé depuis {age}', { age: trend.age })}</span
											>{/if}
									</div>
								{/if}
								<svg viewBox="0 0 {PLOT.width} 100" preserveAspectRatio="none" aria-hidden="true">
									<polygon points={trend.area} />
									<polyline points={trend.points} />
								</svg>
								<span class="tick top">{trend.max} {trend.unit}</span>
								<span class="tick bottom">{trend.min}</span>
							</div>
							<!-- Trop basse pour la courbe, la figure la dit en chiffres. -->
							<p class="span cw-label" aria-hidden="true">
								{t('{label} :', { label: RANGE_LABELS[range].label })}
								{trend.min}–{trend.max}
								{trend.unit}
							</p>
							<figcaption class="axis">
								<span>{RANGE_LABELS[range].axis}</span><span>{t('maintenant')}</span>
							</figcaption>
						</figure>
					{:else}
						<p class="cw-label waiting">{t('courbe de conso : premier relevé dans une minute')}</p>
					{/if}

					{#if ups.replace || ups.overload || ups.bypass || (ups.charging && ups.state === 'line')}
						<p class="flags font-mono">
							{#if ups.replace}<span class="cw-warn-text">{t('BATTERIE À REMPLACER')}</span>{/if}
							{#if ups.overload}<span class="cw-warn-text">{t('SURCHARGE')}</span>{/if}
							{#if ups.bypass}<span class="cw-warn-text">{t('BYPASS')}</span>{/if}
							{#if ups.charging && ups.state === 'line'}<span>{t('EN CHARGE')}</span>{/if}
						</p>
					{/if}
				</article>
			{/each}
		</div>
	{:else}
		<p class="cw-label none">{t('Aucun onduleur déclaré sur ce serveur NUT.')}</p>
	{/if}
</Panel>

<style>
	/* La carte se remplit : la courbe prend la hauteur que les chiffres laissent. */
	.list {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
	}
	.ups {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
		min-width: 0;
		container-type: inline-size;
	}
	.model {
		display: flex;
		justify-content: space-between;
		gap: 0.5rem;
		margin: 0;
		padding-bottom: 0.15rem;
		border-bottom: 1px solid var(--color-line);
		font-weight: 400;
	}
	/* Trop étroite pour tout tenir sur une ligne, les chiffres passent sous la batterie plutôt que de
	   déborder. */
	.main {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 1rem;
	}
	/* La batterie s'étire, les chiffres se calent contre le bord droit. */
	.battery {
		position: relative;
		flex: 1 1 9rem;
		min-width: 5rem;
		max-width: 22rem;
		margin-right: auto;
		display: flex;
		align-items: center;
	}
	.cells {
		flex: 1;
		display: grid;
		grid-template-columns: repeat(10, 1fr);
		gap: 2px;
		height: 2.4rem;
		padding: 3px;
		border: 1px solid var(--c);
	}
	.cells span {
		background: var(--color-line-soft);
	}
	.cells .on {
		background: var(--c);
		box-shadow: var(
			--no-glow,
			0 0 calc(0.35rem * var(--glow))
				color-mix(in srgb, var(--c) min(100%, 60% * var(--glow)), transparent)
		);
	}
	.cap {
		width: 4px;
		height: 1rem;
		background: var(--c);
	}
	/* En charge, le premier élément éteint s'allume doucement ; sur batterie, le dernier allumé bat. */
	.charging .cells .on + span:not(.on),
	.charging .cells span:first-child:not(.on) {
		animation: ups-fill 1.8s ease-in-out infinite;
	}
	.alarm .cells .on:has(+ span:not(.on)),
	.alarm .cells .on:last-child {
		animation: ups-drain 1.2s steps(2, jump-none) infinite;
	}
	@keyframes ups-fill {
		50% {
			background: color-mix(in srgb, var(--c) 55%, transparent);
		}
	}
	@keyframes ups-drain {
		50% {
			opacity: 0.2;
		}
	}
	.figures {
		min-width: 0;
	}
	.figures p {
		margin: 0;
	}
	.big {
		color: var(--color-bright);
		font-size: 1.5rem;
		line-height: 1.1;
		white-space: nowrap;
	}
	.unit {
		margin-left: 0.15rem;
		font-size: 0.9rem;
		color: var(--color-label);
	}
	.readout {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 0.2rem 1rem;
		margin: 0;
		padding-top: 0.3rem;
		border-top: 1px solid var(--color-line);
	}
	.readout div {
		display: flex;
		align-items: baseline;
		gap: 0.45rem;
		min-width: 0;
	}
	.readout .volts {
		gap: 1rem;
	}
	.readout dd {
		margin: 0;
		color: var(--color-bright);
		font-size: 0.85rem;
		white-space: nowrap;
	}
	.readout small {
		margin-left: 0.35rem;
		color: var(--color-label);
		font-size: 0.7rem;
	}
	.model-name {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	/* La courbe prend la place qui reste ; trop basse pour se lire, elle devient une ligne de chiffres
	   (`.span`), qui seule fixe le minimum de la carte. */
	.trend {
		flex: 1;
		min-height: 1.1rem;
		display: flex;
		flex-direction: column;
		margin: 0;
		container: trend / size;
	}
	.plot {
		position: relative;
		flex: 1;
		min-height: 2.5rem;
		border: 1px solid var(--color-line-soft);
	}
	.span {
		display: none;
		margin: 0;
		color: var(--acc);
	}
	@container trend (max-height: 3.5rem) {
		.trend .plot,
		.trend .axis {
			display: none;
		}
		.trend .span {
			display: block;
		}
	}
	svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}
	polygon {
		fill: var(--acc);
		fill-opacity: 0.12;
	}
	polyline {
		fill: none;
		stroke: var(--acc);
		stroke-width: 1.5;
		vector-effect: non-scaling-stroke;
		filter: var(
			--no-glow,
			drop-shadow(
				0 0 calc(0.2rem * var(--glow))
					color-mix(in srgb, var(--acc) min(100%, 55% * var(--glow)), transparent)
			)
		);
	}
	/* L'heure pas encore relevée : hachurée, pour qu'on ne la prenne pas pour une conso nulle. */
	.pending {
		position: absolute;
		inset: 0 auto 0 0;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 0 0.5rem;
		background: repeating-linear-gradient(
			135deg,
			color-mix(in srgb, var(--color-line) 70%, transparent) 0 1px,
			transparent 1px 7px
		);
		color: var(--color-label);
		font-size: 0.65rem;
		letter-spacing: 0.08em;
		text-align: center;
	}
	/* Les extrêmes à gauche : à droite passe le relevé le plus récent, celui qu'on regarde. */
	.tick {
		position: absolute;
		left: 0.3rem;
		padding: 0 0.2rem;
		background: rgb(0 0 0 / 0.65);
		color: var(--color-label);
		font-size: 0.65rem;
		line-height: 1;
	}
	.tick.top {
		top: 0.2rem;
	}
	.conso dt,
	.conso dd {
		color: var(--acc);
	}
	.tick.bottom {
		bottom: 0.2rem;
	}
	.axis {
		display: flex;
		justify-content: space-between;
		margin-top: 0.15rem;
		color: var(--color-label);
		font-size: 0.6rem;
		letter-spacing: 0.08em;
	}
	.waiting {
		margin: 0;
	}
	/* Empilée (téléphone), la carte ne reçoit pas de hauteur : la courbe fixe la sienne. */
	@media (max-width: 1180px) {
		.trend {
			min-height: 7rem;
		}
	}
	/* Une carte basse se resserre : batterie plus fine, chiffres un peu plus petits, moins d'écart. */
	@container card (max-height: 16.5rem) {
		.ups {
			gap: 0.35rem;
		}
		.cells {
			height: 1.6rem;
		}
		.big {
			font-size: 1.2rem;
		}
	}
	/* Basse, un seul onduleur : son modèle s'efface, la source est déjà dans le titre. */
	@container card (max-height: 16.5rem) {
		.model.solo {
			display: none;
		}
	}
	/* Basse et étroite : la batterie dessinée laisse la place à son chiffre, déjà affiché à côté. */
	@container card (max-height: 16.5rem) and (max-width: 24rem) {
		.battery {
			display: none;
		}
	}
	.flags {
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem 0.9rem;
		margin: 0;
		font-size: 0.7rem;
		letter-spacing: 0.12em;
		color: var(--color-label);
	}
	.none {
		margin: 0;
	}
	/* Une carte étroite empile la batterie au-dessus des chiffres. */
	@container (max-width: 17rem) {
		.main {
			flex-wrap: wrap;
			gap: 0.5rem 1rem;
		}
		.battery {
			flex-basis: 100%;
		}
		.big {
			font-size: 1.25rem;
		}
	}
	.problem {
		max-width: 14rem;
		padding: 0.3rem 0.5rem;
		color: var(--color-red);
	}
</style>
