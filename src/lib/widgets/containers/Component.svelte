<script>
	import { formatBytes, NO_VALUE } from '#lib/format.js';
	import { autoScroll } from '#lib/fx/auto-scroll.js';
	import { t } from '#lib/i18n/t.js';
	import Panel from '#lib/ui/Panel.svelte';
	import ContainerLogs from './ContainerLogs.svelte';

	/**
	 * Chaque conteneur : ceux en défaut d'abord, avec leur raison, puis ceux qui tournent, les plus
	 * gourmands en tête, puis les arrêtés. Le CPU se lit comme `docker stats` : 100 % par cœur occupé.
	 * @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading', source?: string }}
	 */
	let { data, status, source } = $props();

	/** Bouton LOGS masqué en démo et hors du réseau local (`screenWidget` pose `logs: false`). */
	const canLogs = $derived(source !== 'mock' && !!data?.source && data?.logs !== false);
	let logsFor = $state('');

	/** @param {number | null} cpu */
	const cpuText = (cpu) =>
		cpu === null || cpu === undefined
			? NO_VALUE
			: `${cpu < 10 ? cpu.toFixed(1) : Math.round(cpu)} %`;
	/** @param {number | null} mem */
	const memText = (mem) =>
		mem === null || mem === undefined ? NO_VALUE : formatBytes(mem, { short: true });
	/** @param {any} row */
	const hint = (row) =>
		row.mem !== null && row.limit
			? t('{name} · RAM {used} sur {limit}', {
					name: row.name,
					used: formatBytes(row.mem),
					limit: formatBytes(row.limit)
				})
			: row.name;
</script>

<Panel tag={t('CONTENEURS')} source={data?.source} {status} hasData={!!data}>
	{#snippet aside()}
		<span class="font-mono text-[.7rem] whitespace-nowrap text-label">
			{#if data.failing}<b class="bad">{t('{n} en défaut', { n: data.failing })}</b
				>&nbsp;·&nbsp;{/if}<b class="text-bright">{data.running}</b>
			{t('/ {total} en marche', { total: data.total })}
		</span>
	{/snippet}

	<div class="wrap font-mono" class:with-logs={canLogs}>
		<div class="row head cw-label" aria-hidden="true">
			<span></span><span>{t('NOM')}</span><span class="num">CPU</span><span class="num">RAM</span
			><span class="num since">{t('DEPUIS')}</span>{#if canLogs}<span></span>{/if}
		</div>
		<ul class="list">
			<!-- Deux hôtes de Portainer peuvent avoir chacun leur « caddy » : le rang départage. -->
			{#each data.rows as row, i (`${row.name}|${i}`)}
				<li class="row" data-state={row.state} data-search title={hint(row)}>
					<span class="dot" aria-hidden="true"></span>
					<span class="name cw-clip" use:autoScroll={row.name}><span>{row.name}</span></span>
					{#if row.state === 'failing'}
						<span class="reason cw-clip" use:autoScroll={row.reason}><span>{row.reason}</span></span
						>
					{:else}
						<span class="num cpu">{row.state === 'running' ? cpuText(row.cpu) : ''}</span>
						<span class="num">{row.state === 'running' ? memText(row.mem) : ''}</span>
						<span class="num since">{row.status}</span>
					{/if}
					{#if canLogs}
						<button
							type="button"
							class="logs-btn cw-card-action font-mono"
							aria-label={t('Journal de {name}', { name: row.name })}
							onclick={() => (logsFor = row.name)}>LOGS</button
						>
					{/if}
					<span class="sr-only">
						{row.state === 'running'
							? t('en marche')
							: row.state === 'failing'
								? t('en défaut')
								: t('arrêté')}
					</span>
				</li>
			{/each}
		</ul>
	</div>
</Panel>

{#if logsFor && canLogs}
	<ContainerLogs source={data.source} name={logsFor} onclose={() => (logsFor = '')} />
{/if}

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
	/* Pastille, nom, puis les chiffres alignés à droite, chacun à sa largeur en chasse fixe. */
	/* `relative` : l'étiquette pour lecteur d'écran (`sr-only`, absolue) reste dans sa ligne. */
	.row {
		position: relative;
		display: grid;
		grid-template-columns: 0.45rem minmax(0, 1fr) 6ch 6ch 6ch;
		gap: 0.6rem;
		align-items: center;
		min-height: 1.55rem;
		padding-inline: 0.25rem;
		border-bottom: 1px solid color-mix(in srgb, var(--color-line) 55%, transparent);
		font-size: 0.72rem;
	}
	.with-logs .row {
		grid-template-columns: 0.45rem minmax(0, 1fr) 6ch 6ch 6ch auto;
	}
	.logs-btn {
		padding: 0 0.35rem;
		min-height: 1.25rem;
		color: var(--color-label);
		font-size: 0.58rem;
		letter-spacing: 0.08em;
		line-height: 1;
	}
	.row:hover .logs-btn,
	.row[data-state='failing'] .logs-btn,
	.logs-btn:focus-visible {
		color: var(--color-bright);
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
	.since {
		color: var(--color-label);
	}
	.reason {
		grid-column: 3 / span 3;
		color: var(--color-warn);
		text-align: right;
	}
	.row[data-state='failing'] .dot {
		background: var(--color-warn);
		box-shadow: 0 0 0.35rem var(--color-warn);
	}
	.row[data-state='stopped'] .dot {
		background: var(--color-label);
	}
	.row[data-state='stopped'] .name {
		color: var(--color-label);
	}
	.bad {
		color: var(--color-warn);
	}
	/* Étroite : la durée laisse sa place au nom. */
	@container (max-width: 20rem) {
		.row {
			grid-template-columns: 0.45rem minmax(0, 1fr) 6ch 6ch;
		}
		.with-logs .row {
			grid-template-columns: 0.45rem minmax(0, 1fr) 6ch 6ch auto;
		}
		.since {
			display: none;
		}
		.reason,
		.row[data-state='stopped'] .since {
			display: block;
			grid-column: 3 / span 2;
		}
	}
	@media (pointer: coarse) {
		.logs-btn {
			min-height: var(--hit);
			padding-inline: 0.6rem;
		}
	}
</style>
