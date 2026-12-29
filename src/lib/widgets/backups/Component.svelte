<script>
	import { formatBytes, formatShare } from '#lib/format.js';
	import { elapsedLabel } from '#lib/freshness.js';
	import { autoScroll } from '#lib/fx/auto-scroll.js';
	import { t } from '#lib/i18n/t.js';
	import Panel from '#lib/ui/Panel.svelte';

	/**
	 * La dernière sauvegarde de chaque machine : en échec ou en retard d'abord, puis les plus vieilles,
	 * puis les machines qui n'en ont aucune. Au pied, la place du stockage et la dernière tâche.
	 * @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading' }}
	 */
	let { data, status } = $props();

	const STATE_WORDS = /** @type {Record<string, string>} */ ({
		get ok() {
			return t('à jour');
		},
		get late() {
			return t('en retard');
		},
		get failed() {
			return t('en échec');
		},
		get none() {
			return t('jamais sauvegardé');
		}
	});
	const KIND_WORDS = /** @type {Record<string, string>} */ ({
		vm: 'VM',
		ct: 'LXC',
		get host() {
			return t('hôte');
		}
	});

	/** @param {any} item */
	const hint = (item) =>
		[item.engine, KIND_WORDS[item.kind] ?? item.kind, item.id, item.name]
			.filter(Boolean)
			.join(' · ');
	let scope = $state(/** @type {'all' | 'external' | 'proxmox'} */ ('all'));
	const hasProxmox = $derived(
		Boolean(data?.items?.some((/** @type {any} */ item) => (item.group ?? 'proxmox') === 'proxmox'))
	);
	const hasExternal = $derived(
		Boolean(data?.items?.some((/** @type {any} */ item) => item.group === 'external'))
	);
	const visibleItems = $derived(
		(data?.items ?? []).filter((/** @type {any} */ item) =>
			!hasProxmox || !hasExternal || scope === 'all'
				? true
				: scope === 'external'
					? item.group === 'external'
					: (item.group ?? 'proxmox') === 'proxmox'
		)
	);
	let fresh = $derived(data ? data.total - data.late - data.failed : 0);
</script>

<Panel tag={t('SAUVEGARDES')} source={data?.source} {status} hasData={!!data}>
	{#snippet aside()}
		<span class="font-mono text-[.7rem] whitespace-nowrap text-label">
			{#if data.late + data.failed}<b class="bad"
					>{t('{n} en retard', { n: data.late + data.failed })}</b
				>&nbsp;·&nbsp;{/if}<b class="text-bright">{fresh}</b>
			{t('/ {total} à jour', { total: data.total })}
		</span>
	{/snippet}

	<div class="wrap font-mono">
		{#if hasProxmox && hasExternal}
			<div class="filters">
				<button type="button" class:active={scope === 'all'} onclick={() => (scope = 'all')}>
					{t('TOUS')}
				</button>
				<button
					type="button"
					class:active={scope === 'external'}
					onclick={() => (scope = 'external')}
				>
					{t('HORS PROXMOX')}
				</button>
				<button
					type="button"
					class:active={scope === 'proxmox'}
					onclick={() => (scope = 'proxmox')}
				>
					PROXMOX
				</button>
			</div>
		{/if}
		<div class="row head cw-label" aria-hidden="true">
			<span></span><span>{t('MACHINE')}</span><span class="num">{t('ÂGE')}</span><span class="num"
				>{t('TAILLE')}</span
			>
		</div>
		<ul class="list">
			{#each visibleItems as item (`${item.source}/${item.kind}/${item.id}`)}
				<li
					class="row"
					class:said={!!item.reason}
					data-state={item.state}
					data-search
					title={hint(item)}
				>
					<span class="dot" aria-hidden="true"></span>
					<span class="name cw-clip" use:autoScroll={item.name}>
						<!-- Un seul enfant : c'est lui que `autoScroll` mesure et fait défiler. -->
						<span
							>{#if item.engine}<span class="eng">{item.engine}</span>{/if}{item.name}</span
						>
					</span>
					{#if item.state === 'failed'}
						<span class="reason">{item.reason}</span>
					{:else if item.state === 'none'}
						<span class="reason">{item.reason ?? t('jamais')}</span>
					{:else}
						<span class="num age">{elapsedLabel(item.ageMs)}</span>
						<span class="num">{formatBytes(item.size, { short: true })}</span>
					{/if}
					{#if !(item.state === 'none' && item.reason)}
						<span class="sr-only">{STATE_WORDS[item.state]}</span>
					{/if}
				</li>
			{/each}
		</ul>
		{#if data.store || data.task}
			<p class="foot cw-label">
				{#if data.store}<span
						>{t('PLACE')}
						<b class="text-bright">{formatShare(data.store.used, data.store.total)}</b></span
					>{/if}
				{#if data.task}<span class:bad={!data.task.ok} title={data.task.status}
						>{t('DERNIÈRE TÂCHE')}
						<b class={data.task.ok ? 'text-bright' : 'bad'}>{data.task.ok ? 'OK' : t('ÉCHEC')}</b>
						{t('il y a {age}', { age: elapsedLabel(data.task.ageMs) })}</span
					>{/if}
			</p>
		{/if}
	</div>
</Panel>

<style>
	.wrap {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-height: 0;
	}
	.filters {
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem;
		margin-bottom: 0.35rem;
	}
	.filters button {
		padding: 0.1rem 0.4rem;
		border: 1px solid var(--color-line);
		background: transparent;
		color: var(--color-label);
		font-size: 0.58rem;
		cursor: pointer;
	}
	.filters button.active {
		border-color: var(--pri);
		color: var(--pri);
	}
	.eng {
		margin-right: 0.35rem;
		padding: 0.02rem 0.24rem;
		border: 1px solid var(--color-line);
		color: var(--sec);
		font-size: 0.56rem;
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
		grid-template-columns: 0.45rem minmax(0, 1fr) 6ch 7ch;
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
	.age {
		color: var(--color-label);
	}
	.reason {
		grid-column: 3 / -1;
		color: var(--color-warn);
		text-align: right;
		white-space: nowrap;
	}
	/* Un motif se lit en entier : à côté du nom s'il tient, sinon dessous, sur autant de lignes qu'il faut. */
	.said {
		display: flex;
		flex-wrap: wrap;
		row-gap: 0;
		padding-block: 0.15rem;
	}
	.said .dot {
		flex: none;
	}
	.said .name {
		max-width: calc(100% - 1.1rem);
	}
	.said .reason {
		max-width: 100%;
		margin-left: auto;
		white-space: normal;
		overflow-wrap: anywhere;
	}
	.row[data-state='late'] .dot,
	.row[data-state='failed'] .dot {
		background: var(--color-warn);
		box-shadow: 0 0 0.35rem var(--color-warn);
	}
	.row[data-state='late'] .age {
		color: var(--color-warn);
	}
	.row[data-state='none'] .dot {
		background: var(--color-label);
	}
	.row[data-state='none'] .name,
	.row[data-state='none'] .reason {
		color: var(--color-label);
	}
	.foot {
		display: flex;
		flex-wrap: wrap;
		gap: 0.2rem 1rem;
		justify-content: space-between;
		margin: 0;
		padding: 0.35rem 0.25rem 0;
		border-top: 1px solid var(--color-line);
		font-size: 0.62rem;
	}
	.bad {
		color: var(--color-warn);
	}
</style>
