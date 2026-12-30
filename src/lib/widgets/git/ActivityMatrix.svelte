<script>
	import { t } from '#lib/i18n/t.js';
	import { activityCells, fmtInt } from './layout.js';

	/**
	 * Matrice d'activité des commits (12 semaines avec trafic, 26 semaines seule),
	 * inspirée de `services/Matrix.svelte` : cases proportionnées, lecture au survol.
	 * Le cadre suit toujours la matrice (`flex: 0 0 auto`) : aucun vide mort à l'intérieur.
	 * @type {{
	 *   activity: import('#lib/providers/git.js').GitActivity,
	 *   weeks: 12 | 26,
	 *   compact?: boolean,
	 *   scale?: number
	 * }}
	 */
	let { activity, weeks = 12, compact = false, scale = 1 } = $props();

	let hovered = $state(/** @type {string | null} */ (null));
	const total = $derived(weeks === 26 ? (activity?.total26 ?? 0) : (activity?.total12 ?? 0));
	const cells = $derived(activity?.status === 'ok' ? activityCells(activity.weeks26, weeks) : []);
	const defaultReadout = $derived(
		total === 0
			? t('Aucun commit sur les {n} dernières semaines', { n: weeks })
			: t('Survoler une case pour le détail quotidien')
	);
</script>

<div
	class="cw-socle activity-matrix"
	class:wide-26={weeks === 26}
	class:is-compact={compact}
	style:--act-scale={scale}
>
	<div class="sec-head">
		<b>{t('Activité commits · {n} sem.', { n: weeks })}</b>
		<span class="rule"></span>
		<span class="meta">
			{#if activity?.status === 'pending'}
				{t('calcul…')}
			{:else if activity?.status === 'budget'}
				{t('budget sans jeton')}
			{:else if activity?.status === 'ok'}
				{t({ one: '{n} commit', other: '{n} commits' }, { n: fmtInt(total) })}
			{:else}
				—
			{/if}
		</span>
	</div>

	{#if activity?.status === 'pending'}
		<p class="empty-msg m-0 font-mono">{t('Calcul des statistiques par GitHub en cours…')}</p>
	{:else if activity?.status === 'budget'}
		<p class="empty-msg m-0 font-mono">
			{t('Activité mise de côté (<= 48 req/h sans jeton) pour préserver commits et état de main.')}
		</p>
	{:else if activity?.status !== 'ok'}
		<p class="empty-msg m-0 font-mono">{t('Statistiques de commits indisponibles.')}</p>
	{:else}
		<div class="matrix-wrap">
			<div class="matrix-days" aria-hidden="true">
				<span>{t('L')}</span><span></span><span>{t('M')}</span><span></span><span>{t('V')}</span
				><span></span><span>{t('D')}</span>
			</div>
			<div
				class="matrix-grid"
				style:--weeks={weeks}
				aria-hidden="true"
				onpointerover={(ev) => {
					const info = /** @type {HTMLElement} */ (ev.target)?.dataset?.info;
					if (info) hovered = info;
				}}
				onpointerleave={() => (hovered = null)}
			>
				{#each cells as cell, i (i)}
					<i class="m-cell l{cell.level}" data-info={cell.label}></i>
				{/each}
			</div>
		</div>
		<div class="matrix-foot">
			<span class="matrix-readout">{hovered ?? defaultReadout}</span>
			<span class="matrix-legend" aria-hidden="true">
				<span>0</span>
				<i class="m-cell l0"></i>
				<i class="m-cell l1"></i>
				<i class="m-cell l2"></i>
				<i class="m-cell l3"></i>
				<i class="m-cell l4"></i>
				<span>+</span>
			</span>
		</div>
	{/if}
</div>

<style>
	.activity-matrix {
		flex: 0 0 auto;
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
		padding: 0.55rem 0.7rem;
		min-height: 0;
	}
	.activity-matrix.is-compact {
		gap: 0.35rem;
		padding: 0.48rem 0.65rem;
	}
	.sec-head {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		font-family: var(--font-mono);
		font-size: 0.68rem;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		color: var(--color-label);
	}
	.sec-head b {
		color: var(--color-ink);
		font-weight: 700;
		white-space: nowrap;
	}
	.sec-head .rule {
		flex: 1;
		height: 1px;
		background: var(--color-line-soft);
	}
	.sec-head .meta {
		color: var(--color-label);
		text-transform: none;
		letter-spacing: 0.04em;
		white-space: nowrap;
	}
	.matrix-wrap {
		flex: 0 0 auto;
		display: grid;
		grid-template-columns: 1.1rem minmax(0, 1fr);
		gap: 0.35rem;
		align-items: stretch;
		height: calc(7.4rem * var(--act-scale, 1));
		overflow: hidden;
	}
	.wide-26 .matrix-wrap {
		height: calc(6.8rem * var(--act-scale, 1));
	}
	.is-compact .matrix-wrap {
		height: calc(6.1rem * var(--act-scale, 1));
	}
	.matrix-days {
		display: grid;
		grid-template-rows: repeat(7, minmax(0, 1fr));
		gap: 2px;
		height: 100%;
		font-family: var(--font-mono);
		font-size: 0.62rem;
		line-height: 1;
		color: var(--color-label);
		text-align: right;
		align-items: center;
	}
	.matrix-grid {
		display: grid;
		grid-template-columns: repeat(var(--weeks, 12), minmax(0, 1fr));
		grid-template-rows: repeat(7, minmax(0, 1fr));
		grid-auto-flow: column;
		gap: 2px;
		height: 100%;
	}
	.wide-26 .matrix-grid {
		gap: 2px;
	}
	.m-cell {
		display: block;
		width: 100%;
		height: 100%;
		min-height: 0;
		align-self: stretch;
		cursor: default;
		transition: filter 0.1s;
	}
	.m-cell.l0 {
		background: transparent;
		box-shadow: inset 0 0 0 1px var(--color-line);
	}
	.m-cell.l1 {
		background: color-mix(in srgb, var(--acc) 26%, #000);
	}
	.m-cell.l2 {
		background: color-mix(in srgb, var(--acc) 52%, #000);
	}
	.m-cell.l3 {
		background: color-mix(in srgb, var(--acc) 78%, #000);
	}
	.m-cell.l4 {
		background: var(--acc);
		box-shadow: var(
			--no-glow,
			0 0 calc(6px * var(--glow)) color-mix(in srgb, var(--acc) 65%, transparent)
		);
	}
	.m-cell:hover {
		filter: brightness(1.35);
		box-shadow: 0 0 0 1px var(--color-bright);
	}
	.matrix-foot {
		flex: 0 0 auto;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.25rem 0.6rem;
		font-family: var(--font-mono);
		font-size: 0.68rem;
		color: var(--color-label);
		min-height: 1.1rem;
	}
	.matrix-readout {
		color: var(--color-bright);
	}
	.matrix-legend {
		display: inline-flex;
		align-items: center;
		gap: 3px;
	}
	.matrix-legend i {
		display: inline-block;
		width: 0.6rem;
		height: 0.6rem;
		min-height: 0;
	}
	.empty-msg {
		font-size: 0.72rem;
		color: var(--color-label);
		padding: 0.4rem 0;
	}
</style>
