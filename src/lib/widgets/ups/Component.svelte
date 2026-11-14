<script>
	import { runtimeLabel } from '#lib/providers/nut.js';
	import Panel from '#lib/ui/Panel.svelte';
	import Sparkline from '#lib/ui/Sparkline.svelte';
	import { onMount } from 'svelte';
	import Arc from './Arc.svelte';

	/** @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading' }} */
	let { data, status } = $props();

	/** Dix éléments de batterie : assez pour lire la charge d'un coup d'œil. */
	const CELLS = 10;

	/** @type {Record<string, { label: string, color: string }>} */
	const STATES = {
		line: { label: 'SECTEUR', color: 'var(--color-green)' },
		battery: { label: 'SUR BATTERIE', color: 'var(--color-warn)' },
		low: { label: 'BATTERIE FAIBLE', color: 'var(--color-red)' },
		off: { label: 'ÉTEINT', color: 'var(--color-label)' },
		unknown: { label: 'INCONNU', color: 'var(--color-label)' }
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
		Boolean(list) &&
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

	/**
	 * Ce que dit la courbe : depuis quand elle est relevée (une heure au plus), ses extrêmes et son unité.
	 * @param {any} ups
	 */
	function trendOf(ups) {
		/** @type {(number | null)[]} */
		const values = ups.history.power;
		const first = values.findIndex((value) => value !== null);
		const known = /** @type {number[]} */ (values.filter((value) => value !== null));
		if (known.length < 2) return null;
		return {
			minutes: values.length - first,
			min: Math.round(Math.min(...known)),
			max: Math.round(Math.max(...known)),
			unit: ups.trendUnit === 'W' ? ' W' : ' %'
		};
	}
</script>

<Panel tag="ONDULEUR" source={data?.source} {status} hasData={!!data}>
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
					{#if upses.length > 1 || ups.model !== ups.name}
						<h3 class="cw-label model">
							<span class="model-name">{ups.model}</span>
							{#if upses.length > 1}<span style="color:{state.color}">{state.label}</span>{/if}
						</h3>
					{/if}

					<div class="main">
						<!-- La batterie : ses éléments s'allument selon la charge ; sur batterie, elle se vide sous les yeux. -->
						<div
							class="battery"
							class:alarm
							class:charging={ups.charging && !alarm}
							role="meter"
							aria-label="Charge de la batterie"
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
						<div class="figures font-mono">
							<p class="big">
								<span class="value">{fixed(ups.charge)}</span><span class="unit">%</span>
							</p>
							<p class="cw-label">batterie</p>
						</div>
						<div class="figures font-mono">
							<p class="big" style:color={alarm ? state.color : undefined}>
								<span class="value">{runtimeLabel(ups.runtime)}</span>
							</p>
							<p class="cw-label">autonomie</p>
						</div>
					</div>

					<dl class="stats font-mono">
						<div>
							<dt class="cw-label">conso</dt>
							<dd
								title={ups.estimated
									? 'Déduite de la charge et de la puissance nominale'
									: undefined}
							>
								{#if ups.power !== null}{ups.estimated ? '≈ ' : ''}{ups.power} W{:else}{fixed(
										ups.load
									)} %{/if}
								{#if ups.power !== null && ups.load !== null}<small
										title="Part de la puissance de l'onduleur">{fixed(ups.load)} %</small
									>{/if}
							</dd>
						</div>
						<!-- Ce que l'onduleur ne mesure pas n'est pas affiché : pas de « — V ». -->
						{#if ups.inputVoltage !== null}
							<div>
								<dt class="cw-label">entrée</dt>
								<dd>{fixed(ups.inputVoltage)} V</dd>
							</div>
						{/if}
						{#if ups.outputVoltage !== null}
							<div>
								<dt class="cw-label">sortie</dt>
								<dd>{fixed(ups.outputVoltage)} V</dd>
							</div>
						{/if}
						{#if ups.temperature !== null}
							<div>
								<dt class="cw-label">temp</dt>
								<dd>{fixed(ups.temperature)} °C</dd>
							</div>
						{/if}
					</dl>

					{#if trend}
						<!-- La consommation minute par minute : la dernière heure, ou depuis le premier relevé. -->
						<figure class="trend font-mono">
							<figcaption class="cw-label">
								<span
									>conso · {trend.minutes >= 60
										? 'dernière heure'
										: `depuis ${trend.minutes} min`}</span
								>
								<span>min {trend.min} · max {trend.max}{trend.unit}</span>
							</figcaption>
							<Sparkline values={ups.history.power} color="var(--acc)" />
							<p class="axis" aria-hidden="true">
								<span>−60 min</span><span>maintenant</span>
							</p>
						</figure>
					{/if}

					{#if ups.replace || ups.overload || ups.bypass || (ups.charging && ups.state === 'line')}
						<p class="flags font-mono">
							{#if ups.replace}<span class="cw-warn-text">BATTERIE À REMPLACER</span>{/if}
							{#if ups.overload}<span class="cw-warn-text">SURCHARGE</span>{/if}
							{#if ups.bypass}<span class="cw-warn-text">BYPASS</span>{/if}
							{#if ups.charging && ups.state === 'line'}<span>EN CHARGE</span>{/if}
						</p>
					{/if}
				</article>
			{/each}
		</div>
	{:else}
		<p class="cw-label none">Aucun onduleur déclaré sur ce serveur NUT.</p>
	{/if}
</Panel>

<style>
	.list {
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
	}
	.ups {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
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
	.main {
		display: flex;
		align-items: center;
		gap: 1rem;
	}
	.battery {
		position: relative;
		flex: 0 1 9rem;
		min-width: 5rem;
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
	.stats {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(5.5rem, 1fr));
		gap: 0.4rem 0.75rem;
		margin: 0;
	}
	.stats div {
		min-width: 0;
		border-top: 1px solid var(--color-line);
		padding-top: 0.2rem;
	}
	.stats dd {
		margin: 0;
		color: var(--color-bright);
		font-size: 0.85rem;
		white-space: nowrap;
	}
	.stats small {
		margin-left: 0.35rem;
		color: var(--color-label);
		font-size: 0.7rem;
	}
	.model-name {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.trend {
		margin: 0;
	}
	.trend figcaption,
	.axis {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 0 0.75rem;
	}
	.trend figcaption {
		margin-bottom: 0.15rem;
	}
	.axis {
		margin: 0.1rem 0 0;
		color: var(--color-label);
		font-size: 0.6rem;
		letter-spacing: 0.08em;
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
</style>
