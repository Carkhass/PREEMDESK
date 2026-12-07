<script>
	import { elapsedLabel } from '#lib/freshness.js';
	import { autoScroll } from '#lib/fx/auto-scroll.js';
	import { locale, t } from '#lib/i18n/t.js';
	import Panel from '#lib/ui/Panel.svelte';

	/**
	 * Les adresses bannies par CrowdSec chez soi : les plus récentes d'abord, le scénario qui les a prises et le
	 * temps qui leur reste ; en tête, les scénarios qui frappent le plus. Une décision prise à la main (cscli) le dit.
	 * @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading' }}
	 */
	let { data, status } = $props();
	const top = $derived((data?.scenarios ?? []).slice(0, 4));
</script>

<Panel tag={t('SÉCURITÉ')} source={data?.source} {status} hasData={!!data}>
	{#snippet aside()}
		<span class="font-mono text-[.7rem] whitespace-nowrap text-label"
			><b class="text-bright">{data.total.toLocaleString(locale())}</b>
			{t({ one: 'bannie', other: 'bannies' }, { n: data.total })}</span
		>
	{/snippet}

	<div class="wrap font-mono">
		{#if top.length}
			<ul class="scenarios" aria-label={t('Scénarios')}>
				{#each top as scenario (scenario.name)}
					<li><span class="what">{scenario.name}</span><b>{scenario.count}</b></li>
				{/each}
			</ul>
		{/if}
		{#if data.bans.length}
			<div class="row head cw-label" aria-hidden="true">
				<span></span><span>{t('ADRESSE')}</span><span class="why">{t('SCÉNARIO')}</span><span
					class="num">{t('RESTE')}</span
				>
			</div>
			<ul class="list">
				{#each data.bans as ban, i (`${ban.value}|${i}`)}
					<li
						class="row"
						data-type={ban.type}
						data-search
						title="{ban.value} · {ban.type}{ban.manual ? t(' · à la main (cscli)') : ''}"
					>
						<span class="dot" aria-hidden="true"></span>
						<span class="ip cw-clip" use:autoScroll={ban.value}><span>{ban.value}</span></span>
						<span class="why cw-clip" use:autoScroll={ban.scenario}
							><span>{ban.manual ? `${ban.scenario} (cscli)` : ban.scenario}</span></span
						>
						<span class="num">{ban.leftMs === null ? '—' : elapsedLabel(ban.leftMs)}</span>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="calm text-label">{t('Aucune adresse bannie.')}</p>
		{/if}
	</div>
</Panel>

<style>
	.wrap {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-height: 0;
		container-type: inline-size;
	}
	.scenarios {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
		margin: 0 0 0.5rem;
		padding: 0;
		list-style: none;
		font-size: 0.68rem;
	}
	.scenarios li {
		display: flex;
		gap: 0.4rem;
		padding: 0.15rem 0.45rem;
		border: 1px solid var(--color-line);
	}
	.scenarios .what {
		color: var(--color-label);
	}
	.scenarios b {
		color: var(--color-red);
	}
	.list {
		flex: 1;
		min-height: 0;
		margin: 0;
		padding: 0;
		list-style: none;
		overflow-y: auto;
	}
	.row {
		display: grid;
		grid-template-columns: 0.45rem minmax(9ch, 1fr) minmax(0, 1fr) 7ch;
		gap: 0.6rem;
		align-items: center;
		min-height: 1.55rem;
		padding-inline: 0.25rem;
		border-bottom: 1px solid color-mix(in srgb, var(--color-line) 55%, transparent);
		font-size: 0.72rem;
	}
	.head {
		min-height: 1.2rem;
		border-bottom-color: var(--color-line);
	}
	.head > span {
		font-size: 0.58rem;
	}
	.dot {
		width: 0.45rem;
		height: 0.45rem;
		border-radius: 50%;
		background: var(--color-red);
	}
	.row:not([data-type='ban']) .dot {
		background: var(--color-warn);
	}
	.ip {
		color: var(--color-ink);
	}
	.why {
		color: var(--color-label);
	}
	.num {
		text-align: right;
		white-space: nowrap;
		color: var(--color-bright);
	}
	.calm {
		margin: auto;
		font-size: 0.75rem;
	}
	/* Étroite : le scénario laisse sa place à l'adresse ; il reste au survol. */
	@container (max-width: 20rem) {
		.row {
			grid-template-columns: 0.45rem minmax(0, 1fr) 7ch;
		}
		.why {
			display: none;
		}
	}
</style>
