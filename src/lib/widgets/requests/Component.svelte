<script>
	import { elapsedLabel } from '#lib/freshness.js';
	import { autoScroll } from '#lib/fx/auto-scroll.js';
	import { t } from '#lib/i18n/t.js';
	import Panel from '#lib/ui/Panel.svelte';

	/**
	 * Les demandes de Seerr : celles en attente en tête, puis les plus récentes. Chaque titre mène à sa
	 * fiche dans Seerr.
	 * @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading' }}
	 */
	let { data, status } = $props();

	/** @type {Record<string, string>} */
	const STATES = {
		get pending() {
			return t('en attente');
		},
		get approved() {
			return t('approuvée');
		},
		get processing() {
			return t('en cours');
		},
		get partial() {
			return t('partielle');
		},
		get available() {
			return t('disponible');
		},
		get declined() {
			return t('refusée');
		},
		get failed() {
			return t('en échec');
		}
	};
	const now = $derived(data ? Date.now() : 0);
	/** La colonne « qui » prend le nom le plus long de la liste : la police est à chasse fixe. */
	const whoWidth = $derived(
		Math.max(0, ...(data?.items ?? []).map((/** @type {any} */ item) => String(item.user).length))
	);
</script>

<Panel tag={t('DEMANDES')} source={data?.source} {status} hasData={!!data}>
	{#snippet aside()}
		<span class="font-mono text-[.7rem] whitespace-nowrap text-label">
			<b class:waiting={data.counts.pending}>{data.counts.pending}</b>
			{t('en attente')} · {t('{n} en cours', { n: data.counts.processing })}
		</span>
	{/snippet}

	{#if data.items.length}
		<ul class="list font-mono" style:--who="{whoWidth}ch">
			{#each data.items as item (item.id)}
				<li class="row" data-state={item.state} data-search>
					<span class="what">
						{#if item.href}
							<a
								class="name cw-clip"
								href={item.href}
								target="_blank"
								rel="noopener noreferrer"
								use:autoScroll={item.title}><span>{item.title}</span></a
							>
						{:else}
							<span class="name cw-clip" use:autoScroll={item.title}><span>{item.title}</span></span
							>
						{/if}
						<span class="meta"
							>{item.kind === 'tv' ? t('série') : t('film')}{item.year
								? ` · ${item.year}`
								: ''}</span
						>
					</span>
					<span class="who"><span class="sr-only">{t('demandé par ')}</span>{item.user}</span>
					<span class="state">{STATES[item.state] ?? item.state}</span>
					<span
						class="cell"
						title={item.at
							? t('il y a {age}', { age: elapsedLabel(now - item.at * 1000) })
							: undefined}
					>
						{#if item.at}<span class="sr-only">{t('il y a ')}</span>{elapsedLabel(
								now - item.at * 1000
							)}{/if}
					</span>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="none font-mono">{t('Aucune demande.')}</p>
	{/if}
</Panel>

<style>
	.list {
		flex: 1;
		min-height: 0;
		margin: 0;
		padding: 0;
		list-style: none;
		overflow-y: auto;
		container-type: inline-size;
	}
	/* Le titre prend la place ; qui, l'état et l'âge s'alignent en colonnes à droite. */
	.row {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 5.6rem 3.4rem;
		gap: 0.5rem;
		align-items: center;
		min-height: 1.9rem;
		padding-inline: 0.25rem;
		border-bottom: 1px solid color-mix(in srgb, var(--color-line) 55%, transparent);
		font-size: 0.72rem;
	}
	.what {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.name {
		color: var(--color-ink);
		text-decoration: none;
	}
	a.name:hover,
	a.name:focus-visible {
		color: var(--color-bright);
		text-decoration: underline;
		text-underline-offset: 0.2em;
	}
	.meta {
		color: var(--color-label);
		font-size: 0.6rem;
	}
	/* Qui a demandé : seulement quand la carte a la place, et toujours en entier (des noms courts). */
	.who {
		display: none;
		color: var(--color-label);
		white-space: nowrap;
	}
	@container (min-width: 26rem) {
		.row {
			grid-template-columns: minmax(0, 1fr) var(--who) 5.6rem 3.4rem;
		}
		.who {
			display: block;
		}
	}
	.state {
		color: var(--color-label);
		text-align: right;
		text-transform: uppercase;
		font-size: 0.62rem;
		letter-spacing: 0.04em;
	}
	.row[data-state='pending'] .state {
		color: var(--color-warn);
	}
	.row[data-state='processing'] .state,
	.row[data-state='partial'] .state,
	.row[data-state='approved'] .state {
		color: var(--acc);
	}
	.row[data-state='available'] .state {
		color: var(--color-green);
	}
	.row[data-state='declined'] .state,
	.row[data-state='failed'] .state {
		color: var(--color-red);
	}
	.cell {
		color: var(--color-label);
		font-variant-numeric: tabular-nums;
		text-align: right;
		white-space: nowrap;
	}
	.waiting {
		color: var(--color-warn);
	}
	.none {
		margin: 0.25rem 0 0;
		color: var(--color-label);
		font-size: 0.66rem;
	}
	/* Au doigt : 44 px de cible pour ouvrir une demande. */
	@media (pointer: coarse) {
		.row {
			min-height: 44px;
		}
	}
</style>
