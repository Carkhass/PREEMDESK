<script>
	import { elapsedLabel } from '#lib/freshness.js';
	import { t } from '#lib/i18n/t.js';
	import Panel from '#lib/ui/Panel.svelte';

	/**
	 * CI / Automatisations (GitLab CI, Woodpecker CI, n8n) :
	 * pipelines et workflows récents, statut runners et échecs sur 24h.
	 * @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading' }}
	 */
	let { data, status } = $props();

	let tab = $state(/** @type {'all' | 'ci' | 'n8n'} */ ('all'));

	const hasBoth = $derived(Boolean(data?.hasCi && data?.hasN8n));
	const effectiveTab = $derived(hasBoth ? tab : 'all');
	const runs = $derived(
		/** @type {any[]} */ (data?.runs ?? []).filter((r) =>
			effectiveTab === 'all' ? true : r.kind === effectiveTab
		)
	);

	/** @param {number | null | undefined} sec */
	const formatDur = (sec) => {
		if (sec === null || sec === undefined || sec <= 0) return '';
		const m = Math.floor(sec / 60);
		const s = sec % 60;
		return m ? `${m}m${String(s).padStart(2, '0')}s` : `${s}s`;
	};
</script>

<Panel tag={t('AUTOMATISATIONS // CI')} source={data?.source} {status} hasData={!!data}>
	{#snippet aside()}
		<span class="font-mono text-[.7rem] whitespace-nowrap text-label">
			{#if data?.failures24h}
				<b class="bad">{t('{n} échec(s)', { n: data.failures24h })}</b>&nbsp;·&nbsp;
			{/if}
			{#if typeof data?.runnersTotal === 'number'}
				<b class="text-bright">{data.runnersOnline}</b>/{data.runnersTotal} {t('runners')}
			{:else}
				<b class="text-bright">{data?.total ?? runs.length}</b> {t('flux')}
			{/if}
		</span>
	{/snippet}

	{#if hasBoth}
		<div class="tabs font-mono">
			<button type="button" class:active={tab === 'all'} onclick={() => (tab = 'all')}
				>{t('TOUT')}</button
			>
			<button type="button" class:active={tab === 'ci'} onclick={() => (tab = 'ci')}>CI / CD</button
			>
			<button type="button" class:active={tab === 'n8n'} onclick={() => (tab = 'n8n')}>n8n</button>
		</div>
	{/if}

	{#if !runs.length}
		<p class="empty font-mono">{t('Aucune exécution récente.')}</p>
	{:else}
		<ul class="list font-mono">
			{#each runs as run (run.id)}
				<li class="row" data-status={run.status} data-search>
					<span class="dot" aria-hidden="true"></span>
					<div class="main">
						<span class="top">
							{#if run.href}
								<a href={run.href} target="_blank" rel="noopener noreferrer">{run.name} ↗</a>
							{:else}
								<b>{run.name}</b>
							{/if}
							<span class="chip">{run.engine}</span>
						</span>
						{#if run.ref || run.durationSec}
							<span class="sub">
								{#if run.ref}<span>{run.ref}</span>{/if}
								{#if run.durationSec}<span>{formatDur(run.durationSec)}</span>{/if}
							</span>
						{/if}
					</div>
					<span class="age">
						{run.status === 'running'
							? t('EN COURS')
							: run.ageMs !== null
								? elapsedLabel(run.ageMs)
								: '—'}
					</span>
				</li>
			{/each}
		</ul>
	{/if}
</Panel>

<style>
	.tabs {
		display: flex;
		gap: 0.35rem;
		margin-bottom: 0.45rem;
	}
	.tabs button {
		padding: 0.14rem 0.45rem;
		border: 1px solid var(--color-line);
		background: transparent;
		color: var(--color-label);
		font-size: 0.62rem;
		cursor: pointer;
	}
	.tabs button.active {
		border-color: var(--pri);
		color: var(--pri);
	}
	.list {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.row {
		display: grid;
		grid-template-columns: 0.45rem minmax(0, 1fr) auto;
		gap: 0.5rem;
		align-items: center;
		padding: 0.32rem 0.2rem;
		border-bottom: 1px solid color-mix(in srgb, var(--color-line) 50%, transparent);
		font-size: 0.72rem;
	}
	.dot {
		width: 0.45rem;
		height: 0.45rem;
		border-radius: 50%;
		background: var(--color-green);
	}
	.row[data-status='failed'] .dot {
		background: var(--color-warn);
		box-shadow: 0 0 0.35rem var(--color-warn);
	}
	.row[data-status='running'] .dot {
		background: var(--sec);
		box-shadow: 0 0 0.35rem var(--sec);
	}
	.row[data-status='paused'] .dot {
		background: var(--color-label);
	}
	.main {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.top {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		min-width: 0;
	}
	.top a,
	.top b {
		color: var(--color-ink);
		text-decoration: none;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.top a:hover {
		color: var(--pri);
	}
	.chip {
		font-size: 0.55rem;
		padding: 0.03rem 0.24rem;
		border: 1px solid var(--color-line);
		color: var(--sec);
		flex-shrink: 0;
	}
	.sub {
		display: flex;
		gap: 0.45rem;
		font-size: 0.62rem;
		color: var(--color-label);
	}
	.age {
		font-size: 0.66rem;
		color: var(--color-label);
		white-space: nowrap;
	}
	.row[data-status='running'] .age {
		color: var(--sec);
	}
	.row[data-status='failed'] .age,
	.bad {
		color: var(--color-warn);
	}
	.empty {
		margin: 0;
		color: var(--color-label);
		font-size: 0.72rem;
	}
</style>
