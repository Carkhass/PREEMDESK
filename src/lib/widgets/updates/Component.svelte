<script>
	import { autoScroll } from '#lib/fx/auto-scroll.js';
	import { t } from '#lib/i18n/t.js';
	import Panel from '#lib/ui/Panel.svelte';

	/**
	 * Les images Docker en retard, les plus lourdes d'abord : version majeure, mineure, correctif, puis
	 * les images refaites sous la même étiquette.
	 * @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading' }}
	 */
	let { data, status } = $props();

	/** @type {Record<string, string>} */
	const KINDS = {
		get major() {
			return t('majeure');
		},
		get minor() {
			return t('mineure');
		},
		get patch() {
			return t('correctif');
		},
		get digest() {
			return t('refaite');
		},
		get other() {
			return t('autre');
		}
	};
	/** La colonne des versions prend la plus longue de la liste : la police est à chasse fixe. */
	const versionWidth = $derived(
		Math.max(
			0,
			...(data?.updates ?? []).map(
				(/** @type {any} */ item) => `${item.current} → ${item.latest}`.length
			)
		)
	);
</script>

<Panel tag={t('MAJ')} source={data?.source} {status} hasData={!!data}>
	{#snippet aside()}
		<span class="font-mono text-[.7rem] whitespace-nowrap text-label">
			<b class:late={data.updates.length}>{data.updates.length}</b>
			{t('/ {n} images', { n: data.watched })}
		</span>
	{/snippet}

	{#if data.updates.length}
		<ul class="list font-mono" style:--versions="{versionWidth}ch">
			{#each data.updates as item (`${item.name}|${item.image}`)}
				<li class="row" data-kind={item.kind} data-search title={item.image}>
					<span class="name cw-clip" use:autoScroll={item.name}><span>{item.name}</span></span>
					<span class="versions cw-clip" use:autoScroll={`${item.current} → ${item.latest}`}
						><span>{item.current} → {item.latest}</span></span
					>
					<span class="kind">{KINDS[item.kind] ?? item.kind}</span>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="fine font-mono">{t('Tout est à jour.')}</p>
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
	}
	/* Le nom prend la place ; les versions et l'écart s'alignent à droite (versions : 1 rem de plus pour le fondu de .cw-clip). */
	.row {
		display: grid;
		/* Les versions prennent leur largeur entière tant que les noms gardent 10 caractères ; en dessous, elles défilent. */
		grid-template-columns: minmax(min(10ch, 30%), 1fr) minmax(0, calc(var(--versions) + 1rem)) 8ch;
		gap: 0.6rem;
		align-items: center;
		min-height: 1.55rem;
		padding-inline: 0.25rem;
		border-bottom: 1px solid color-mix(in srgb, var(--color-line) 55%, transparent);
		font-size: 0.72rem;
	}
	.name {
		color: var(--color-ink);
	}
	.versions {
		color: var(--color-bright);
		font-variant-numeric: tabular-nums;
	}
	.kind {
		color: var(--color-label);
		text-align: right;
		text-transform: uppercase;
		font-size: 0.62rem;
		letter-spacing: 0.04em;
	}
	.row[data-kind='major'] .kind {
		color: var(--color-warn);
	}
	.row[data-kind='minor'] .kind {
		color: var(--acc);
	}
	.late {
		color: var(--color-warn);
	}
	.fine {
		margin: 0.25rem 0 0;
		color: var(--color-green);
		font-size: 0.72rem;
	}
</style>
