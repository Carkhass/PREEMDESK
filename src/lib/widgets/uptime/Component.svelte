<script>
	import { NO_VALUE } from '#lib/format.js';
	import { autoScroll } from '#lib/fx/auto-scroll.js';
	import { t } from '#lib/i18n/t.js';
	import Panel from '#lib/ui/Panel.svelte';

	/**
	 * Chaque sonde d'Uptime Kuma ou de Gatus : en panne d'abord, puis en attente, en maintenance, et en ligne.
	 * @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading' }}
	 */
	let { data, status } = $props();

	const STATE_WORDS = /** @type {Record<string, string>} */ ({
		get down() {
			return t('en panne');
		},
		get pending() {
			return t('en attente');
		},
		get maintenance() {
			return t('en maintenance');
		},
		get up() {
			return t('en ligne');
		}
	});
	/** @param {number | null} ms */
	const msText = (ms) =>
		ms === null ? NO_VALUE : ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
	/** @param {any} row */
	const hint = (row) =>
		[
			row.name,
			row.type,
			STATE_WORDS[row.state],
			row.certDays !== null && t('certificat : {days} j', { days: row.certDays })
		]
			.filter(Boolean)
			.join(' · ');
</script>

<Panel tag={t('DISPONIBILITÉ')} source={data?.source} {status} hasData={!!data}>
	{#snippet aside()}
		<span class="font-mono text-[.7rem] whitespace-nowrap text-label">
			{#if data.down}<b class="bad">{t('{n} en panne', { n: data.down })}</b>&nbsp;·&nbsp;{/if}<b
				class="text-bright">{data.up}</b
			>
			{t('/ {total} en ligne', { total: data.total })}
		</span>
	{/snippet}

	<div class="wrap font-mono">
		<div class="row head cw-label" aria-hidden="true">
			<span></span><span>{t('SONDE')}</span><span class="state">{t('ÉTAT')}</span><span class="num"
				>{t('RÉPONSE')}</span
			>
		</div>
		<ul class="list">
			{#each data.rows as row, i (`${row.name}|${i}`)}
				<li class="row" data-state={row.state} data-search title={hint(row)}>
					<span class="dot" aria-hidden="true"></span>
					<span class="name cw-clip" use:autoScroll={row.name}><span>{row.name}</span></span>
					<span class="state">{STATE_WORDS[row.state]}</span>
					<span class="num">{row.state === 'up' ? msText(row.ms) : ''}</span>
				</li>
			{/each}
		</ul>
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
		grid-template-columns: 0.45rem minmax(0, 1fr) 13ch 7ch;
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
		background: var(--color-green);
	}
	.name {
		color: var(--color-ink);
	}
	.state {
		color: var(--color-label);
		white-space: nowrap;
	}
	.num {
		color: var(--color-bright);
		text-align: right;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.row[data-state='down'] .dot {
		background: var(--color-red);
		box-shadow: 0 0 0.35rem var(--color-red);
	}
	.row[data-state='down'] .state,
	.row[data-state='down'] .name {
		color: var(--color-red);
	}
	.row[data-state='pending'] .dot {
		background: var(--color-warn);
	}
	.row[data-state='pending'] .state {
		color: var(--color-warn);
	}
	.row[data-state='maintenance'] .dot {
		background: var(--color-label);
	}
	.bad {
		color: var(--color-red);
	}
	/* Étroite : l'état se lit à la pastille ; le mot laisse sa place au nom. */
	@container (max-width: 20rem) {
		.row {
			grid-template-columns: 0.45rem minmax(0, 1fr) 7ch;
		}
		.state {
			display: none;
		}
	}
</style>
