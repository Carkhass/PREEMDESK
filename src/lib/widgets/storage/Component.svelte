<script>
	import { barWidth } from '#lib/format.js';
	import { autoScroll } from '#lib/fx/auto-scroll.js';
	import { t } from '#lib/i18n/t.js';
	import CardGear from '#lib/ui/CardGear.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import { CARD_FIELDS, hiddenOf } from '../fields.js';
	import { COLUMN_GAP_REM, blockColumns, columnsIn } from '../guests/columns.js';
	import { compositeParts, donutSectors, storageViewOf, summarizeVolumes } from './views.js';

	/**
	 * Les volumes, chacun avec son nom, sa valeur et sa barre — ou l'une des vues graphiques choisies
	 * dans la roue crantée (`bars`, `donut`, `bay`, `silos`).
	 * Dessous, les disques physiques que la source connaît : état, modèle, température, usure d'un SSD.
	 * Plusieurs sources réunies : chacune dans son socle, en colonnes quand la carte est large.
	 * @type {{
	 *   data: any,
	 *   status: 'ok' | 'warn' | 'down' | 'loading',
	 *   options?: { view?: string, hide?: string[] },
	 *   onstorage?: (choice: { view: import('./views.js').StorageView }) => Promise<string>,
	 *   onhide?: (hide: string[]) => Promise<string>
	 * }}
	 */
	let { data, status, options = {}, onstorage, onhide } = $props();
	const hidden = $derived(hiddenOf('storage', options.hide));
	const view = $derived(storageViewOf(options));
	const menuId = $props.id();

	const VIEW_CHOICES = [
		{
			value: /** @type {import('./views.js').StorageView} */ ('bars'),
			get label() {
				return t('Barres');
			}
		},
		{
			value: /** @type {import('./views.js').StorageView} */ ('donut'),
			get label() {
				return t('Anneau');
			}
		},
		{
			value: /** @type {import('./views.js').StorageView} */ ('bay'),
			get label() {
				return t('Baies');
			}
		},
		{
			value: /** @type {import('./views.js').StorageView} */ ('silos'),
			get label() {
				return t('Colonnes');
			}
		}
	];

	let busy = $state(false);
	let problem = $state('');
	/** Secteur survolé ou focalisé dans une vue anneau : `{ host, index }` ou `null`. */
	let activeSector = $state(/** @type {{ key: string, index: number } | null} */ (null));

	/** @param {import('./views.js').StorageView} next */
	async function chooseView(next) {
		if (!onstorage || busy || view === next) return;
		busy = true;
		problem = (await onstorage({ view: next })) ?? '';
		busy = false;
	}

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
		/** @type {any[]} */
		const allDisks = Array.isArray(data?.disks)
			? data.disks.filter((/** @type {any} */ item) => host === undefined || item.host === host)
			: [];
		const disks = hidden.has('disks') ? [] : allDisks;
		const summary = summarizeVolumes(volumes);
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
		const alert =
			volumes.some((v) => v.alert || (v.pct ?? 0) >= 85) ||
			disks.some((d) => d.health === 'failed');
		return {
			host,
			key: host ?? '__single__',
			volumes,
			summary,
			disks,
			allDisks,
			cols,
			grid,
			alert
		};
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
		const heights = blocks.map(({ volumes, disks }) => {
			const diskH = disks.length ? 1.7 + disks.length * 1.45 : 0;
			let volH = volumes.length * 1.9;
			if (view === 'donut') volH = volumes.length ? Math.max(8.5, volumes.length * 2.1) : 0;
			else if (view === 'bay')
				volH = volumes.length ? 1.8 + Math.ceil(volumes.length / 2) * 3.4 : 0;
			else if (view === 'silos') volH = volumes.length ? 10.2 : 0;
			return 2.4 + volH + diskH;
		});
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

	/**
	 * Infobulle complète au survol d'un disque : nom, modèle, capacité/type, verdict SMART, température et usure.
	 * @param {any} disk
	 */
	function diskTooltip(disk) {
		const head = [disk.name, disk.model].filter(Boolean).join(' — ');
		const spec = [disk.size, disk.kind].filter(Boolean).join(' · ');
		const smart = disk.reason
			? disk.reason
			: disk.health
				? t('{name} : {message}', { name: 'SMART', message: HEALTH_WORDS[disk.health] })
				: t('{name} : {message}', { name: 'SMART', message: t('inconnu') });
		return [
			spec ? `${head} (${spec})` : head,
			smart,
			disk.temp !== null && disk.temp !== undefined
				? `${t('{label} :', { label: t('Température') })} ${disk.temp} °C`
				: null,
			disk.wear !== null && disk.wear !== undefined
				? `${t('{label} :', { label: t('Usure') })} ${disk.wear} % (${Math.max(0, 100 - disk.wear)} % ${t('restant')})`
				: null
		]
			.filter(Boolean)
			.join('\n');
	}

	/**
	 * Infobulle d'un volume (Silos, Baies, Anneau, Barres) : occupation + infos SMART du disque correspondant
	 * (ex. `disk1` sur Unraid) ou résumé SMART des disques physiques de l'hôte.
	 * @param {any} volume
	 * @param {number} pct
	 * @param {any[]} allDisks
	 */
	function volumeTooltip(volume, pct, allDisks) {
		const base = `${volume.name} · ${volume.value} (${pct}%)`;
		if (!allDisks.length) return base;
		const key = String(volume.name ?? '').toLowerCase();
		const exact =
			allDisks.find((d) => String(d.name ?? '').toLowerCase() === key) ??
			allDisks.find((d) => {
				const dn = String(d.name ?? '').toLowerCase();
				return dn && (key.includes(dn) || dn.includes(key));
			});
		if (exact) return `${base}\n\n${diskTooltip(exact)}`;
		const lines = allDisks.map((d) => {
			const health = d.reason ?? (d.health ? HEALTH_WORDS[d.health] : t('inconnu'));
			const extra = [
				d.temp !== null && d.temp !== undefined ? `${d.temp} °C` : null,
				d.wear !== null && d.wear !== undefined ? `${t('Usure')} ${d.wear} %` : null
			]
				.filter(Boolean)
				.join(' · ');
			return `• ${d.name}${d.model ? ` (${d.model})` : ''} — ${health}${extra ? ` · ${extra}` : ''}`;
		});
		return `${base}\n\n${t('{label} :', { label: 'SMART' })}\n${lines.join('\n')}`;
	}
</script>

{#snippet gear()}
	<CardGear title={t('Stockage')} fields={CARD_FIELDS['storage']} {hidden} {onhide} {problem}>
		{#if onstorage}
			<fieldset class="field row wide" disabled={busy}>
				<legend>{t('Affichage')}</legend>
				<div class="segments">
					{#each VIEW_CHOICES as choice (choice.value)}
						<label class="segment">
							<input
								class="sr-only"
								type="radio"
								name="{menuId}-view"
								value={choice.value}
								checked={view === choice.value}
								onchange={() => chooseView(choice.value)}
							/>
							<span>{choice.label}</span>
						</label>
					{/each}
				</div>
			</fieldset>
		{/if}
	</CardGear>
{/snippet}

{#snippet content(
	/** @type {ReturnType<typeof blockOf>} */ { key, volumes, summary, disks, allDisks, cols, grid }
)}
	{#if volumes.length}
		{#if view === 'donut'}
			{@const sectors = donutSectors(summary.items)}
			{@const focused = activeSector?.key === key ? (sectors[activeSector.index] ?? null) : null}
			<div class="donut-wrap">
				<div class="donut-box">
					<svg class="donut-svg" viewBox="0 0 160 160" aria-hidden="true">
						<circle class="donut-inner" cx="80" cy="80" r="47" />
						{#each sectors as sector, i (sector.volume.name)}
							<g
								class="donut-sector"
								class:dim={focused && focused !== sector}
								style="--c:{sector.color}"
								role="presentation"
								onmouseenter={() => (activeSector = { key, index: i })}
								onmouseleave={() => {
									if (activeSector?.key === key && activeSector.index === i) activeSector = null;
								}}
							>
								<path class="donut-track" d={sector.trackPath} />
								{#if sector.usedPath}
									<path
										class="donut-used"
										class:alert={sector.volume.alert || sector.pct >= 85}
										d={sector.usedPath}
									/>
								{/if}
								<path class="donut-tick" d={sector.tickPath} />
							</g>
						{/each}
					</svg>
					<div
						class="donut-center font-mono"
						style:--c={focused ? focused.color : 'var(--color-bright)'}
					>
						<span class="donut-lbl">{focused ? focused.volume.name : t('TOTAL')}</span>
						<span class="donut-pct">{focused ? focused.pct : summary.pct}%</span>
						{#if focused}
							<span class="donut-sub">{focused.usedLabel ?? focused.volume.value}</span>
						{:else if summary.usedLabel}
							<span class="donut-sub">{summary.usedLabel}</span>
						{/if}
					</div>
				</div>
				<ul class="donut-legend">
					{#each sectors as sector, i (sector.volume.name)}
						<li
							class="donut-item"
							class:active={focused === sector}
							data-search
							title={volumeTooltip(sector.volume, sector.pct, allDisks)}
							onmouseenter={() => (activeSector = { key, index: i })}
							onmouseleave={() => {
								if (activeSector?.key === key && activeSector.index === i) activeSector = null;
							}}
						>
							<div class="donut-item-top">
								<span class="donut-swatch" style="background:{sector.color}" aria-hidden="true"
								></span>
								<span class="donut-name text-bright">{sector.volume.name}</span>
								<span class="donut-val font-mono" style="color:{sector.color}">{sector.pct}%</span>
							</div>
							<span class="donut-meta font-mono text-label">{sector.volume.value}</span>
						</li>
					{/each}
				</ul>
			</div>
		{:else if view === 'bay'}
			{@const parts = compositeParts(summary)}
			<div class="bay-wrap">
				<div class="bay-head font-mono">
					<span class="text-label">{t('TOTAL')} · {summary.pct}%</span>
					{#if summary.usedLabel && summary.totalLabel}
						<span class="text-bright"
							>{summary.usedLabel} <span class="text-label">/ {summary.totalLabel}</span></span
						>
					{/if}
				</div>
				<div class="bay-bar" aria-hidden="true">
					{#each parts as part (part.volume.name)}
						{#if part.share > 0}
							<div
								class="bay-seg"
								style="width:{part.share}%;background:{part.color}"
								title={volumeTooltip(part.volume, part.pct, allDisks)}
							></div>
						{/if}
					{/each}
				</div>
				<div class="bay-grid">
					{#each summary.items as item (item.volume.name)}
						<div
							class="bay-tile"
							data-search
							title={volumeTooltip(item.volume, item.pct, allDisks)}
						>
							<div class="bay-tile-top">
								<span class="bay-name text-bright">{item.volume.name}</span>
								<span class="bay-pct font-mono" style="color:{item.color}">{item.pct}%</span>
							</div>
							<div
								class="cw-seg bay-mini"
								class:cw-seg-alert={item.volume.alert || item.pct >= 85}
								style="--c:{item.color}"
							>
								<div style="width:{barWidth(item.pct)}"></div>
							</div>
							<div class="bay-val font-mono text-label">{item.volume.value}</div>
						</div>
					{/each}
				</div>
			</div>
		{:else if view === 'silos'}
			<div class="silos-wrap">
				<div class="silos-plot">
					<div class="silos-warn" aria-hidden="true">
						<span class="font-mono">85%</span>
					</div>
					{#each summary.items as item (item.volume.name)}
						<div class="silo" data-search title={volumeTooltip(item.volume, item.pct, allDisks)}>
							<span class="silo-pct font-mono" style="color:{item.color}">{item.pct}%</span>
							<div class="silo-tube">
								<div
									class="silo-fill"
									class:alert={item.volume.alert || item.pct >= 85}
									style="height:{barWidth(item.pct)};--c:{item.color}"
								></div>
							</div>
							<span class="silo-name text-bright">{item.volume.name}</span>
							<span class="silo-cap font-mono text-label"
								>{item.totalLabel ?? item.volume.value}</span
							>
						</div>
					{/each}
				</div>
			</div>
		{:else}
			<div class="volumes" style="--n:{volumes.length}">
				{#each volumes as volume (volume.name)}
					<div
						class="volume"
						data-search
						title={volumeTooltip(volume, Math.round(volume.pct ?? 0), allDisks)}
					>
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
					<li class="row" data-health={disk.health} data-search title={diskTooltip(disk)}>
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
	tag={t('STOCKAGE')}
	source={data?.source}
	{status}
	hasData={!!data}
	tagAction={onstorage || onhide ? gear : undefined}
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
						<section
							class="block cw-socle"
							class:block-alert={block.alert && view !== 'bars'}
							style="--rows:{Math.max(1, block.volumes.length)}"
						>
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
	.block-alert {
		border-left-color: var(--color-warn);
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
	   permet. Au-delà, les lignes s'écartent. Son minimum, la forme serrée, est celui de la carte. */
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

	/* === VUE 1 : ANNEAU SECTEURS (donut double-couche) === */
	.donut-wrap {
		flex: 1 1 auto;
		display: flex;
		align-items: center;
		gap: 0.85rem;
		padding-block: 0.2rem;
		container-type: inline-size;
	}
	.donut-box {
		position: relative;
		width: clamp(6.6rem, 36cqw, 8.6rem);
		aspect-ratio: 1;
		flex: none;
	}
	.donut-svg {
		width: 100%;
		height: 100%;
		overflow: visible;
	}
	.donut-inner {
		fill: none;
		stroke: var(--color-line-soft);
		stroke-width: 1;
		stroke-dasharray: 2 3;
	}
	.donut-sector {
		cursor: pointer;
		transition: opacity 0.14s ease;
	}
	.donut-sector.dim {
		opacity: 0.42;
	}
	.donut-track {
		fill: none;
		stroke: color-mix(in srgb, var(--color-line) 70%, transparent);
		stroke-width: 15;
		stroke-linecap: butt;
	}
	.donut-used {
		fill: none;
		stroke: var(--c, var(--acc));
		stroke-width: 15;
		stroke-linecap: butt;
		stroke-dasharray: 5 2;
	}
	.donut-used.alert {
		filter: var(
			--no-glow,
			drop-shadow(
				0 0 calc(0.25rem * var(--glow, 1))
					color-mix(in srgb, var(--c, var(--color-warn)) 80%, transparent)
			)
		);
	}
	:global(.gauges-neon) .donut-used {
		stroke-dasharray: none;
		filter: var(
			--no-glow,
			drop-shadow(
				0 0 calc(0.28rem * var(--glow, 1)) color-mix(in srgb, var(--c, var(--acc)) 75%, transparent)
			)
		);
	}
	.donut-tick {
		fill: none;
		stroke: var(--c, var(--acc));
		stroke-width: 2;
		opacity: 0.55;
	}
	.donut-center {
		position: absolute;
		inset: 18%;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		text-align: center;
		pointer-events: none;
		gap: 0.05rem;
	}
	.donut-lbl {
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 0.58rem;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--color-label);
	}
	.donut-pct {
		font-size: 1.08rem;
		font-weight: 700;
		line-height: 1.05;
		color: var(--c, var(--color-bright));
	}
	.donut-sub {
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 0.6rem;
		color: var(--color-label);
	}
	.donut-legend {
		flex: 1 1 auto;
		min-width: 0;
		margin: 0;
		padding: 0;
		list-style: none;
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}
	.donut-item {
		display: flex;
		flex-direction: column;
		padding: 0.15rem 0.3rem;
		margin-inline: -0.3rem;
		cursor: pointer;
	}
	.donut-item.active,
	.donut-item:hover {
		background: rgb(255 255 255 / 0.045);
	}
	.donut-item-top {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		min-width: 0;
		font-size: 0.78rem;
		line-height: 1.2;
	}
	.donut-swatch {
		width: 0.45rem;
		height: 0.45rem;
		flex: none;
	}
	.donut-name {
		flex: 1 1 auto;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.donut-val {
		flex: none;
		font-size: 0.72rem;
		font-weight: 700;
	}
	.donut-meta {
		padding-left: 0.85rem;
		font-size: 0.65rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	@container (max-width: 16rem) {
		.donut-wrap {
			flex-direction: column;
			align-items: stretch;
			gap: 0.55rem;
		}
		.donut-box {
			width: 7.4rem;
			margin-inline: auto;
		}
	}

	/* === VUE 4 : BAIES + BARRE COMPOSITE === */
	.bay-wrap {
		flex: 1 1 auto;
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		container-type: inline-size;
	}
	.bay-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.5rem;
		font-size: 0.68rem;
	}
	.bay-bar {
		display: flex;
		height: 0.62rem;
		border: 1px solid var(--color-line);
		background: repeating-linear-gradient(
			-45deg,
			rgb(255 255 255 / 0.04) 0 4px,
			transparent 4px 9px
		);
		overflow: hidden;
	}
	.bay-seg {
		height: 100%;
		border-right: 2px solid var(--color-void);
	}
	.bay-seg:last-child {
		border-right: none;
	}
	.bay-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.4rem;
	}
	.bay-tile {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		min-width: 0;
		padding: 0.4rem 0.5rem;
		border: 1px solid color-mix(in srgb, var(--color-line) 75%, transparent);
		background: rgb(255 255 255 / 0.02);
	}
	.bay-tile-top {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.35rem;
		font-size: 0.76rem;
		line-height: 1.15;
	}
	.bay-name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.bay-pct {
		flex: none;
		font-size: 0.72rem;
		font-weight: 700;
	}
	.bay-mini {
		height: 0.42rem;
	}
	.bay-val {
		font-size: 0.64rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	@container (max-width: 13.5rem) {
		.bay-grid {
			grid-template-columns: minmax(0, 1fr);
		}
	}

	/* === VUE 5 : COLONNES / CUVES VERTICALES === */
	.silos-wrap {
		flex: 1 1 auto;
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		min-height: 9.2rem;
		padding-top: 0.35rem;
	}
	.silos-plot {
		position: relative;
		flex: 1 1 auto;
		display: flex;
		align-items: stretch;
		gap: 0.55rem;
		min-height: 8.6rem;
	}
	/* Ligne de seuil 85 % alignée sur la zone des tubes (1.25rem en haut pour %, 2.1rem en bas pour les labels). */
	.silos-warn {
		position: absolute;
		inset-inline: 0;
		bottom: calc(2.15rem + (100% - 3.4rem) * 0.85);
		border-top: 1px dashed color-mix(in srgb, var(--color-warn) 50%, transparent);
		pointer-events: none;
		z-index: 1;
	}
	.silos-warn > span {
		position: absolute;
		right: 0;
		bottom: 0.1rem;
		font-size: 0.56rem;
		color: color-mix(in srgb, var(--color-warn) 80%, transparent);
	}
	.silo {
		flex: 1 1 0;
		min-width: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.25rem;
	}
	.silo-pct {
		font-size: 0.7rem;
		font-weight: 700;
		line-height: 1;
		height: 1rem;
	}
	.silo-tube {
		flex: 1 1 auto;
		width: 100%;
		max-width: 4.2rem;
		min-height: 4.5rem;
		padding: 2px;
		border: 1px solid var(--color-line);
		background: color-mix(in srgb, var(--color-line-soft) 75%, transparent);
		display: flex;
		align-items: flex-end;
	}
	.silo-fill {
		width: 100%;
		background: repeating-linear-gradient(
			0deg,
			var(--c, var(--acc)) 0 0.32rem,
			var(--color-void) 0.32rem 0.46rem
		);
	}
	.silo-fill.alert {
		filter: var(
			--no-glow,
			drop-shadow(
				0 0 calc(0.28rem * var(--glow, 1))
					color-mix(in srgb, var(--c, var(--color-warn)) 80%, transparent)
			)
		);
	}
	:global(.gauges-neon) .silo-fill {
		background: linear-gradient(
			180deg,
			var(--c, var(--acc)) 0%,
			color-mix(in srgb, var(--c, var(--acc)) 40%, transparent) 100%
		);
		box-shadow: var(
			--no-glow,
			0 0 calc(0.45rem * var(--glow, 1)) color-mix(in srgb, var(--c, var(--acc)) 65%, transparent)
		);
	}
	.silo-name,
	.silo-cap {
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		text-align: center;
		line-height: 1.15;
	}
	.silo-name {
		font-size: 0.72rem;
	}
	.silo-cap {
		font-size: 0.62rem;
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
