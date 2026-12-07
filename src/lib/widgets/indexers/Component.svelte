<script>
	import { NO_VALUE } from '#lib/format.js';
	import { autoScroll } from '#lib/fx/auto-scroll.js';
	import { locale, t } from '#lib/i18n/t.js';
	import Panel from '#lib/ui/Panel.svelte';

	/**
	 * Chaque indexeur de Prowlarr : ceux en échec d'abord, puis les actifs, ceux qui ont le plus servi en
	 * tête, puis les désactivés. Requêtes et envois comptés sur 7 jours.
	 * @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading' }}
	 */
	let { data, status } = $props();

	/** @param {number | null} value */
	const countText = (value) => (value === null ? NO_VALUE : value.toLocaleString(locale()));
	/** @param {number | null} ms */
	const msText = (ms) =>
		ms === null ? NO_VALUE : ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
	/** @param {number} until */
	const untilText = (until) =>
		t('en échec, réessai à {time}', {
			time: new Date(until).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })
		});
	const STATE_WORDS = /** @type {Record<string, string>} */ ({
		get ok() {
			return t('actif');
		},
		get failing() {
			return t('en échec');
		},
		get off() {
			return t('désactivé');
		}
	});
</script>

<Panel tag={t('INDEXEURS')} source={data?.source} {status} hasData={!!data}>
	{#snippet aside()}
		<span class="font-mono text-[.7rem] whitespace-nowrap text-label">
			{#if data.failing}<b class="bad">{t('{n} en échec', { n: data.failing })}</b
				>&nbsp;·&nbsp;{/if}<b class="text-bright">{data.enabled - data.failing}</b>
			{t('/ {total} actifs', { total: data.enabled })}
		</span>
	{/snippet}

	<div class="wrap font-mono">
		<div class="row head cw-label" aria-hidden="true">
			<span></span><span>{t('NOM')}</span><span class="num">{t('REQ.')}</span><span class="num"
				>{t('ENVOIS')}</span
			><span class="num ms">{t('RÉPONSE')}</span>
		</div>
		<ul class="list">
			{#each data.rows as row (row.id)}
				<li
					class="row"
					data-state={row.state}
					data-search
					title={row.until ? `${row.name} · ${untilText(row.until)}` : row.name}
				>
					<span class="dot" aria-hidden="true"></span>
					<span class="name cw-clip" use:autoScroll={row.name}><span>{row.name}</span></span>
					{#if row.state === 'off'}
						<span class="reason">{t('désactivé')}</span>
					{:else}
						<span class="num">{countText(row.queries)}</span>
						<span class="num">{countText(row.grabs)}</span>
						<span class="num ms">{msText(row.ms)}</span>
					{/if}
					<span class="sr-only">{STATE_WORDS[row.state]}</span>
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
	/* `relative` : l'étiquette pour lecteur d'écran (`sr-only`, absolue) reste dans sa ligne. */
	.row {
		position: relative;
		display: grid;
		grid-template-columns: 0.45rem minmax(0, 1fr) 6ch 6ch 7ch;
		gap: 0.6rem;
		align-items: center;
		min-height: 1.55rem;
		padding-inline: 0.25rem;
		border-bottom: 1px solid color-mix(in srgb, var(--color-line) 55%, transparent);
		font-size: 0.72rem;
	}
	/* La grille garde la taille des lignes (ses colonnes sont en `ch`) : seul le texte rapetisse. */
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
	.num {
		color: var(--color-bright);
		text-align: right;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.ms {
		color: var(--color-label);
	}
	.reason {
		grid-column: 3 / -1;
		color: var(--color-label);
		text-align: right;
	}
	.row[data-state='failing'] .dot {
		background: var(--color-warn);
		box-shadow: 0 0 0.35rem var(--color-warn);
	}
	.row[data-state='failing'] .name {
		color: var(--color-warn);
	}
	.row[data-state='off'] .dot {
		background: var(--color-label);
	}
	.row[data-state='off'] .name {
		color: var(--color-label);
	}
	.bad {
		color: var(--color-warn);
	}
	/* Étroite : le temps de réponse laisse sa place au nom. */
	@container (max-width: 20rem) {
		.row {
			grid-template-columns: 0.45rem minmax(0, 1fr) 6ch 6ch;
		}
		.ms {
			display: none;
		}
	}
</style>
