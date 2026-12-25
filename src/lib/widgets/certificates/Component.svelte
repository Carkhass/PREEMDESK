<script>
	import { autoScroll } from '#lib/fx/auto-scroll.js';
	import { t } from '#lib/i18n/t.js';
	import Panel from '#lib/ui/Panel.svelte';

	/**
	 * Les certificats des hôtes en https : expirés et bientôt expirés d'abord, puis ceux qu'aucune autorité
	 * publique ne signe (une autorité à soi), puis les autres, les plus proches de leur fin en tête.
	 * @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading' }}
	 */
	let { data, status } = $props();

	const STATE_WORDS = /** @type {Record<string, string>} */ ({
		get expired() {
			return t('expiré');
		},
		get soon() {
			return t('bientôt expiré');
		},
		get untrusted() {
			return t('non reconnu');
		},
		get ok() {
			return t('valide');
		},
		get unknown() {
			return t('injoignable');
		}
	});
	/** @param {any} row */
	const hint = (row) =>
		[row.host, row.issuer && t('émis par {issuer}', { issuer: row.issuer }), STATE_WORDS[row.state]]
			.filter(Boolean)
			.join(' · ');
	const fine = $derived(data ? data.total - data.expired - data.soon : 0);
	const domains = $derived(/** @type {any[]} */ (data?.domains ?? []));
	let tab = $state(/** @type {'certs' | 'domains'} */ ('certs'));
	const hasBoth = $derived(Boolean((data?.rows?.length ?? 0) > 0 && domains.length > 0));
	const effectiveTab = $derived(
		hasBoth ? tab : domains.length && !(data?.rows?.length ?? 0) ? 'domains' : 'certs'
	);
	/** La plus longue valeur de chaque colonne, en caractères : la police est à chasse fixe. */
	const widest = (/** @type {(row: any) => string} */ text) =>
		Math.max(
			6,
			...(data?.rows ?? []).map((/** @type {any} */ row) => String(text(row) ?? '').length)
		);
	const hostCh = $derived(widest((row) => row.host));
	const issuerCh = $derived(widest((row) => row.reason ?? row.issuer));
</script>

<Panel tag={t('CERTIFICATS')} {status} hasData={!!data}>
	{#snippet aside()}
		<span class="font-mono text-[.7rem] whitespace-nowrap text-label">
			{#if data.expired + data.soon}<b class="bad"
					>{t('{n} à renouveler', { n: data.expired + data.soon })}</b
				>&nbsp;·&nbsp;{/if}<b class="text-bright">{fine}</b>
			/ {data.total}
		</span>
	{/snippet}

	<div class="wrap font-mono" style:--host="{hostCh}ch" style:--issuer="{issuerCh}ch">
		{#if hasBoth}
			<div class="tabs">
				<button
					type="button"
					class:active={effectiveTab === 'certs'}
					onclick={() => (tab = 'certs')}
				>
					TLS ({data.total})
				</button>
				<button
					type="button"
					class:active={effectiveTab === 'domains'}
					onclick={() => (tab = 'domains')}
				>
					{t('DOMAINES')} ({domains.length})
				</button>
			</div>
		{/if}
		{#if effectiveTab === 'domains'}
			<div class="row head cw-label" aria-hidden="true">
				<span></span><span>{t('DOMAINE')}</span><span class="issuer">{t('REGISTRAR')}</span><span
					class="num">{t('RESTE')}</span
				>
			</div>
			<ul class="list">
				{#each domains as d (d.domain)}
					<li class="row" data-state={d.state} data-search>
						<span class="dot" aria-hidden="true"></span>
						<span class="name cw-clip" use:autoScroll={d.domain}><span>{d.domain}</span></span>
						<span class="issuer cw-clip" use:autoScroll={d.registrar || 'RDAP'}
							><span>{d.registrar || 'RDAP'}</span></span
						>
						<span class="num">{d.days === null ? '—' : t('{days} j', { days: d.days })}</span>
					</li>
				{/each}
			</ul>
		{:else}
			<div class="row head cw-label" aria-hidden="true">
				<span></span><span>{t('HÔTE')}</span><span class="issuer">{t('ÉMETTEUR')}</span><span
					class="num">{t('RESTE')}</span
				>
			</div>
			<ul class="list">
				{#each data.rows as row (row.origin)}
					<li class="row" data-state={row.state} data-search title={hint(row)}>
						<span class="dot" aria-hidden="true"></span>
						<span class="name cw-clip" use:autoScroll={row.host}><span>{row.host}</span></span>
						<span class="issuer cw-clip" use:autoScroll={row.reason ?? row.issuer}
							><span>{row.reason ?? row.issuer}</span></span
						>
						<span class="num">{row.days === null ? '' : t('{days} j', { days: row.days })}</span>
						<span class="sr-only">{STATE_WORDS[row.state]}</span>
					</li>
				{/each}
			</ul>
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
	.tabs {
		display: flex;
		gap: 0.35rem;
		margin-bottom: 0.35rem;
	}
	.tabs button {
		padding: 0.1rem 0.42rem;
		border: 1px solid var(--color-line);
		background: transparent;
		color: var(--color-label);
		font-size: 0.58rem;
		cursor: pointer;
	}
	.tabs button.active {
		border-color: var(--pri);
		color: var(--pri);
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
		/* Chaque colonne s'arrête à son texte le plus long : à court de place, elles perdent d'abord leur vide, à
		   parts égales, avant qu'un texte défile. Le reste de la largeur va aux jours, alignés à droite. Le
		   rem de plus : la marge du fondu de `.cw-clip`. */
		grid-template-columns:
			0.45rem minmax(0, calc(var(--host) + 1rem)) minmax(0, calc(var(--issuer) + 1rem))
			minmax(6ch, 1fr);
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
	.issuer {
		color: var(--color-label);
	}
	.num {
		color: var(--color-bright);
		text-align: right;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.row[data-state='soon'] .dot {
		background: var(--color-warn);
		box-shadow: 0 0 0.35rem var(--color-warn);
	}
	.row[data-state='soon'] .num {
		color: var(--color-warn);
	}
	.row[data-state='expired'] .dot {
		background: var(--color-red);
		box-shadow: 0 0 0.35rem var(--color-red);
	}
	.row[data-state='expired'] .num {
		color: var(--color-red);
	}
	.row[data-state='untrusted'] .dot,
	.row[data-state='unknown'] .dot {
		background: var(--color-label);
	}
	.bad {
		color: var(--color-warn);
	}
	/* Étroite : l'émetteur laisse sa place à l'hôte. */
	@container (max-width: 20rem) {
		.row {
			grid-template-columns: 0.45rem minmax(0, 1fr) 6ch;
		}
		.issuer {
			display: none;
		}
	}
</style>
