<script>
	import { barWidth } from '#lib/format.js';
	import { autoScroll } from '#lib/fx/auto-scroll.js';
	import { t } from '#lib/i18n/t.js';
	import CardGear from '#lib/ui/CardGear.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import { CARD_FIELDS, hiddenOf } from '../fields.js';
	import { COLUMN_GAP_REM, blockColumns, columnsIn } from '../guests/columns.js';

	/**
	 * Les volumes, chacun avec son nom, sa valeur et sa barre. La carte comble sa hauteur : la taille du
	 * texte et des barres suit la place de chaque volume (`cqh`), d'une forme serrée jusqu'à ×1,4, puis les
	 * lignes s'espacent. Tout en CSS : la mesure du mode édition, qui essaie des hauteurs, la voit aussitôt.
	 * Dessous, les disques physiques que la source connaît : état, modèle, température, usure d'un SSD.
	 * Plusieurs sources réunies : chacune dans son socle, en colonnes quand la carte est large.
	 * @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading', options?: { hide?: string[] }, onhide?: (hide: string[]) => Promise<string> }}
	 */
	let { data, status, options = {}, onhide } = $props();
	const hidden = $derived(hiddenOf('storage', options.hide));

	/**
	 * Les volumes et les disques d'une machine, et les colonnes de sa liste : une colonne seulement si la source
	 * la renseigne pour un disque au moins.
	 * @param {string} [host] Sans hôte, ceux de la seule source.
	 */
	function blockOf(host) {
		/** @param {any} list @param {string} part @returns {any[]} */
		const own = (list, part) =>
			hidden.has(part) || !Array.isArray(list)
				? []
				: list.filter((item) => host === undefined || item.host === host);
		const volumes = own(data?.volumes, 'volumes');
		const disks = own(data?.disks, 'disks');
		const cols = {
			model: !hidden.has('model') && disks.some((disk) => disk.model || disk.reason),
			temp: !hidden.has('temp') && disks.some((disk) => disk.temp !== null),
			wear: !hidden.has('wear') && disks.some((disk) => disk.wear !== null)
		};
		const grid = [
			'0.45rem',
			cols.model ? 'minmax(4ch, auto)' : 'minmax(0, 1fr)',
			cols.model ? 'minmax(0, 1fr)' : '',
			cols.temp ? '5ch' : '',
			cols.wear ? '6ch' : ''
		]
			.filter(Boolean)
			.join(' ');
		return { host, volumes, disks, cols, grid };
	}
	/** Les machines réunies, chacune dans son socle ; vide pour une carte à une seule source. */
	const blocks = $derived(
		(data?.hosts?.length ?? 0) + (data?.offline?.length ?? 0) > 1
			? /** @type {string[]} */ (data.hosts).map((host) => blockOf(host))
			: []
	);
	let width = $state(0);
	const columns = $derived.by(() => {
		const rem = width ? parseFloat(getComputedStyle(document.documentElement).fontSize) || 16 : 16;
		// En rem, à leur forme serrée : le titre et ses marges, les volumes, puis les disques sous leur en-tête.
		const heights = blocks.map(
			({ volumes, disks }) =>
				2.4 + volumes.length * 1.9 + (disks.length ? 1.7 + disks.length * 1.45 : 0)
		);
		return blockColumns(heights, columnsIn(width / rem), (data?.offline?.length ?? 0) * 2.4).map(
			(ranks) => ranks.map((i) => blocks[i])
		);
	});
	const HEALTH_WORDS = /** @type {Record<string, string>} */ ({
		get ok() {
			return t('sain');
		},
		get failed() {
			return t('en défaut');
		}
	});
</script>

{#snippet gear()}
	<CardGear title={t('Stockage')} fields={CARD_FIELDS['storage']} {hidden} {onhide} />
{/snippet}

{#snippet content(/** @type {ReturnType<typeof blockOf>} */ { volumes, disks, cols, grid })}
	{#if volumes.length}
		<div class="volumes" style="--n:{volumes.length}">
			{#each volumes as volume (volume.name)}
				<div class="volume" data-search>
					<div class="line flex items-center justify-between gap-3">
						<span class="name text-bright">{volume.name}</span>
						<span class="value font-mono whitespace-nowrap text-label">{volume.value}</span>
					</div>
					<div class="cw-seg bar" class:cw-seg-alert={volume.alert} style="--c:{volume.color}">
						<div style="width:{barWidth(volume.pct)}"></div>
					</div>
				</div>
			{/each}
		</div>
	{/if}

	{#if disks.length}
		<div class="disks font-mono" class:alone={!volumes.length} style="--grid:{grid}">
			<div class="row head cw-label" aria-hidden="true">
				<span></span><span>{t('DISQUE')}</span>{#if cols.model}<span>{t('MODÈLE')}</span
					>{/if}{#if cols.temp}<span class="num">{t('TEMP')}</span>{/if}{#if cols.wear}<span
						class="num">{t('USURE')}</span
					>{/if}
			</div>
			<ul class="list">
				{#each disks as disk (disk.name)}
					<li class="row" data-health={disk.health} data-search title={disk.model || disk.name}>
						<span class="dot" aria-hidden="true"></span>
						<span class="disk-name text-bright">{disk.name}</span>
						{#if cols.model}
							<span class="model cw-clip" use:autoScroll={disk.reason ?? disk.model}
								><span>{disk.reason ?? disk.model}</span></span
							>
						{/if}
						{#if cols.temp}<span class="num">{disk.temp === null ? '' : `${disk.temp}°`}</span>{/if}
						{#if cols.wear}<span class="num">{disk.wear === null ? '' : `${disk.wear} %`}</span
							>{/if}
						{#if disk.health}<span class="sr-only">{HEALTH_WORDS[disk.health]}</span>{/if}
					</li>
				{/each}
			</ul>
		</div>
	{/if}
{/snippet}

{#snippet noteAside()}
	<span class="font-mono text-[.7rem] text-label">{data.note}</span>
{/snippet}

<!-- La source dans le titre : la carte peut lire Proxmox comme Unraid, et un desk en montrer plusieurs. -->
<Panel
	tag="STORAGE"
	source={data?.source}
	{status}
	hasData={!!data}
	tagAction={onhide ? gear : undefined}
	aside={data?.note ? noteAside : undefined}
>
	{#if blocks.length}
		<div
			class="sources"
			style="--columns:{columns.length};--gap-columns:{COLUMN_GAP_REM}rem"
			bind:offsetWidth={width}
		>
			{#each columns as column, c (c)}
				<div class="column">
					{#if c === 0}
						{#each data.offline as host (host)}
							<p class="host cw-socle font-mono text-micro">
								<span class="text-bright">{host.toUpperCase()}</span>
								<span class="text-red">· {t('HORS LIGNE')}</span>
							</p>
						{/each}
					{/if}
					{#each column as block (block.host)}
						<section class="block cw-socle" style="--rows:{Math.max(1, block.volumes.length)}">
							<h3 class="host font-mono text-micro text-bright">
								<span>{block.host?.toUpperCase()}</span>
								<span class="note text-label">{data.notes?.[block.host ?? '']}</span>
							</h3>
							{@render content(block)}
						</section>
					{/each}
				</div>
			{/each}
		</div>
	{:else}
		{@render content(blockOf())}
	{/if}
</Panel>

<style>
	.sources {
		flex: 1 0 auto;
		display: grid;
		grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
		column-gap: var(--gap-columns);
	}
	.column,
	.block {
		display: flex;
		flex-direction: column;
	}
	.column {
		gap: 0.5rem;
	}
	/* La hauteur en trop va aux volumes, à parts égales d'un socle à l'autre. */
	.block {
		flex: var(--rows) 0 auto;
	}
	.host {
		display: flex;
		flex-wrap: wrap;
		gap: 0 0.4rem;
		margin: 0 0 0.25rem;
		font-weight: inherit;
		letter-spacing: 0.12em;
	}
	p.host {
		margin: 0;
	}
	.note {
		margin-left: auto;
		letter-spacing: 0;
	}
	/* Sur le plateau, la liste prend la hauteur que la carte lui laisse, et chaque volume en reçoit une
	   part : `--f`, la taille de son nom, en découle, entre 0,75 et 1,33 rem, sans dépasser ce que la largeur
	   permet. Au-delà, les lignes
	   s'écartent. Son minimum, la forme serrée, est celui de la carte. */
	.volumes {
		/* Bornée aussi par la largeur : une carte étroite et haute ne fait pas passer ses noms à la ligne. */
		--f: clamp(0.75rem, min(100cqh / var(--n) / 2.5, 5.5cqw), 1.33rem);
		flex: 1 1 auto;
		min-height: calc(var(--n) * 2.5 * 0.75rem);
		display: flex;
		flex-direction: column;
		justify-content: space-evenly;
		container-type: size;
	}
	.line {
		line-height: 1.25;
	}
	.name {
		min-width: 0;
		font-size: var(--f);
		overflow-wrap: anywhere;
	}
	.value {
		font-size: calc(var(--f) * 0.8);
	}
	.bar {
		height: calc(var(--f) * 0.55);
		margin-top: calc(var(--f) * 0.25);
	}
	/* Les disques : des lignes de taille fixe sous les volumes, qui gardent la place qui reste. */
	.disks {
		flex: none;
		margin-top: 0.5rem;
		container-type: inline-size;
	}
	.disks.alone {
		margin-top: 0;
	}
	.list {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	/* `relative` : l'étiquette pour lecteur d'écran (`sr-only`, absolue) reste dans sa ligne. */
	.row {
		position: relative;
		display: grid;
		grid-template-columns: var(--grid);
		gap: 0.6rem;
		align-items: center;
		min-height: 1.45rem;
		padding-inline: 0.25rem;
		border-bottom: 1px solid color-mix(in srgb, var(--color-line) 55%, transparent);
		font-size: 0.72rem;
	}
	.list .row:last-child {
		border-bottom: none;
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
		background: var(--color-label);
	}
	.row[data-health='ok'] .dot {
		background: var(--color-green);
	}
	.row[data-health='failed'] .dot {
		background: var(--color-red);
		box-shadow: 0 0 0.35rem var(--color-red);
	}
	.row[data-health='failed'] .model {
		color: var(--color-red);
	}
	.disk-name {
		white-space: nowrap;
	}
	.model {
		color: var(--color-label);
	}
	.num {
		color: var(--color-bright);
		text-align: right;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	/* Étroite : le modèle laisse la place au nom et aux chiffres. */
	@container (max-width: 16rem) {
		.row {
			grid-template-columns: 0.45rem minmax(0, 1fr) auto auto;
		}
		.row > :nth-child(3):not(.num) {
			display: none;
		}
	}
	/* Empilée (écran étroit), la carte suit son contenu : la taille d'avant, sans conteneur. */
	@media (max-width: 1180px) {
		.volumes {
			--f: 0.95rem;
			min-height: 0;
			gap: 0.5rem;
			container-type: normal;
		}
	}
</style>
