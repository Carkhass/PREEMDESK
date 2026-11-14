<script>
	import { runtimeLabel } from '#lib/providers/nut.js';
	import Panel from '#lib/ui/Panel.svelte';
	import Sparkline from '#lib/ui/Sparkline.svelte';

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

	/** @param {number | null} value @param {number} [digits] */
	const fixed = (value, digits = 0) => (value === null ? '—' : value.toFixed(digits));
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
		<div class="list">
			{#each upses as ups (ups.name)}
				{@const state = STATES[ups.state]}
				{@const charge = ups.charge ?? 0}
				{@const alarm = ups.state === 'battery' || ups.state === 'low'}
				<article class="ups" style="--c:{state.color}" data-search>
					{#if upses.length > 1 || ups.model !== ups.name}
						<h3 class="cw-label model">
							<span class="cw-clip">{ups.model}</span>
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
								{#if ups.power !== null && ups.load !== null}<small>{fixed(ups.load)} %</small>{/if}
							</dd>
						</div>
						<div>
							<dt class="cw-label">entrée</dt>
							<dd>{fixed(ups.inputVoltage)} V</dd>
						</div>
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

					{#if ups.history.load.filter((/** @type {number | null} */ v) => v !== null).length > 1}
						<div class="trend">
							<p class="cw-label">charge · 1 h</p>
							<Sparkline values={ups.history.load} color="var(--acc)" />
						</div>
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
	.trend p {
		margin: 0 0 0.15rem;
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
