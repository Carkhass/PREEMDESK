<script>
	import { barWidth } from '#lib/format.js';
	import { elapsedLabel } from '#lib/freshness.js';
	import { autoScroll } from '#lib/fx/auto-scroll.js';
	import { t } from '#lib/i18n/t.js';
	import CardGear from '#lib/ui/CardGear.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import { CARD_FIELDS, hiddenOf } from '../fields.js';

	/** @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading', options?: { hide?: string[] }, onhide?: (hide: string[]) => Promise<string> }} */
	let { data, status, options = {}, onhide } = $props();
	const masked = $derived(hiddenOf('plex-now', options.hide));

	// Au-delà, la carte déborderait : le reste est résumé par « +N ».
	const MAX_ROWS = 3;

	const streams = $derived(data?.streams ?? []);
	const shown = $derived(streams.slice(0, MAX_ROWS));
	const hidden = $derived(streams.length - shown.length);
	const single = $derived(streams.length === 1 ? streams[0] : null);
	/** Les sources de la carte : chaque nom ouvre son interface, quand elle est connue. */
	const origins = $derived(data?.origins ?? [{ name: data?.source, href: null }]);

	/** Sans image, le texte prend toute la largeur. @param {Event} event */
	function hide(event) {
		/** @type {HTMLElement} */ (event.currentTarget).style.display = 'none';
	}
</script>

<!-- LECTURE, quel que soit le lecteur : ses sources se nomment à droite, et chaque ligne dit d'où elle vient. -->
{#snippet gear()}
	<CardGear title={t('Lecture')} fields={CARD_FIELDS['plex-now']} hidden={masked} {onhide} />
{/snippet}

<Panel
	tagAction={onhide ? gear : undefined}
	tag={streams.length ? t('LECTURE//{n} FLUX', { n: streams.length }) : t('LECTURE//NOW')}
	{status}
	hasData={!!data}
>
	{#snippet aside()}
		<span class="font-mono text-[.7rem] text-label">
			{#each origins as origin, i (origin.name)}{#if i}{' · '}{/if}{#if origin.href}<a
						class="origin"
						href={origin.href}
						target="_blank"
						rel="noopener noreferrer"
						title={t('Ouvrir {name}', { name: origin.name })}
						aria-label={t('Ouvrir {name} dans un nouvel onglet', { name: origin.name })}
						>{origin.name}</a
					>{:else}{origin.name}{/if}{/each}
		</span>
	{/snippet}

	{#if single}
		{@const service = single.source ?? data.source ?? ''}
		{@const details = [
			single.user && single.user !== '—' ? single.user : null,
			single.player,
			single.decision,
			single.state
		]
			.filter(Boolean)
			.join(' · ')}
		<div class="flex fit min-h-32 items-center gap-4" data-search>
			{#if single.poster}
				<img
					class="cover cw-halo"
					src="/api/plex/poster/{encodeURIComponent(single.id)}"
					alt=""
					onerror={hide}
				/>
			{/if}
			<div class="flex min-w-0 flex-1 flex-col gap-1.5">
				{#if service}
					<div class="stream-head">
						<span class="stream-service">{service}</span>
						<span class="stream-pct">{Math.round(single.progress ?? 0)} %</span>
					</div>
				{/if}
				{#if details}
					<p class="stream-meta m-0">{details}</p>
				{/if}
				<p class="single-title m-0 text-xl font-bold tracking-[.04em] text-bright">
					{single.title}
				</p>
				<div
					class="cw-seg mt-1"
					style="--c:var(--acc)"
					role="img"
					aria-label={t('{n} % lus', { n: single.progress })}
				>
					<div style="width:{barWidth(single.progress)}"></div>
				</div>
			</div>
		</div>
	{:else if streams.length}
		<ul class="streams fit">
			{#each shown as stream (stream.id)}
				{@const service = stream.source ?? data.source ?? ''}
				{@const meta = [
					stream.user && stream.user !== '—' ? stream.user : null,
					stream.decision,
					stream.state === 'paused' ? stream.state : null
				]
					.filter(Boolean)
					.join(' · ')}
				<li class="stream" data-search>
					{#if stream.poster}
						<img
							class="thumb"
							src="/api/plex/poster/{encodeURIComponent(stream.id)}"
							alt=""
							onerror={hide}
						/>
					{/if}
					<div class="stream-body">
						{#if service}
							<div class="stream-head">
								<span class="stream-service">{service}</span>
								<span class="stream-pct">{Math.round(stream.progress ?? 0)} %</span>
							</div>
						{/if}
						{#if meta}
							<div class="stream-meta">{meta}</div>
						{/if}
						<p class="stream-title">{stream.title}</p>
						<div
							class="cw-seg"
							style="--c:var(--acc)"
							role="img"
							aria-label={t('{n} % lus', { n: stream.progress })}
						>
							<div style="width:{barWidth(stream.progress)}"></div>
						</div>
					</div>
				</li>
			{/each}
			{#if hidden}
				<li class="stream-more">
					{t({ one: '+{n} autre', other: '+{n} autres' }, { n: hidden })}
				</li>
			{/if}
		</ul>
	{:else}
		{@const recent = data.recent ?? []}
		{@const upcoming = data.upcoming ?? []}
		{@const shownRecent = masked.has('recent') ? 0 : recent.length}
		{@const shownUpcoming = masked.has('upcoming') ? 0 : upcoming.length}
		<div class="idle fit" data-search>
			<div class="idle-body">
				<p
					class="cw-clip m-0 text-lg font-bold tracking-[.06em] text-bright"
					use:autoScroll={data.idle}
				>
					<span
						>{t('AUCUN STREAM')}
						<span class="idle-detail font-mono text-[.72rem] font-normal text-label"
							>{data.idle}</span
						></span
					>
				</p>
				{#if shownRecent || shownUpcoming}
					<!-- Un seul pas pour les deux listes, celui de la plus longue : même taille de texte. -->
					<div class="lists" style="--n:{Math.max(shownRecent, shownUpcoming)}">
						{#if recent.length && !masked.has('recent')}
							<div class="list">
								<h3 class="cw-label">{t('derniers flux')}</h3>
								<ul data-stretch>
									{#each recent as item, i (i)}
										<li data-search>
											{#if data.mixed}
												<!-- Plusieurs lecteurs : un carré de couleur dit d'où vient la ligne. -->
												<span class="mark" data-source={item.source} title={item.source}
													><span class="sr-only">{item.source}</span></span
												>
											{/if}
											{#if item.user && item.user !== '—'}
												<span class="who cw-clip" title={item.user} use:autoScroll={item.user}
													><span>{item.user}</span></span
												>
											{/if}
											<span class="name cw-clip" use:autoScroll={item.title}
												><span>{item.title}</span></span
											>
											{#if item.at}
												<span class="meta">{elapsedLabel(Date.now() - item.at * 1000)}</span>
											{/if}
										</li>
									{/each}
								</ul>
							</div>
						{/if}
						{#if upcoming.length && !masked.has('upcoming')}
							<div class="list">
								<h3 class="cw-label">{t('à venir')}</h3>
								<ul data-stretch>
									{#each upcoming as item, i (i)}
										<li data-search>
											<span class="name cw-clip" use:autoScroll={item.title}
												><span>{item.title}</span></span
											>
											<span class="meta when">{item.when}</span>
										</li>
									{/each}
								</ul>
							</div>
						{/if}
					</div>
				{/if}
			</div>
		</div>
	{/if}
</Panel>

<style>
	.origin {
		color: inherit;
		text-decoration: none;
	}
	.origin:hover,
	.origin:focus-visible {
		color: var(--color-bright);
		text-decoration: underline;
		text-underline-offset: 0.2em;
	}
	.origin:focus-visible {
		outline: 1px dashed currentColor;
		outline-offset: 2px;
	}
	/* Au doigt, 44 px de cible sans agrandir la ligne. */
	@media (pointer: coarse) {
		.origin {
			display: inline-flex;
			align-items: center;
			min-height: 44px;
			margin-block: calc((44px - 1.2rem) / -2);
		}
	}
	.cover {
		flex: none;
		width: 5.2rem;
		height: 7.6rem;
		object-fit: cover;
	}
	.thumb {
		flex: none;
		width: 3.1rem;
		height: 4.65rem;
		object-fit: cover;
		border: 1px solid var(--color-line);
	}
	/* Plusieurs flux : chaque lecture a son bloc (service, utilisateur · mode, titre, barre). */
	.streams {
		margin: 0;
		padding: 0.25rem 0 0;
		list-style: none;
		display: flex;
		flex-direction: column;
		justify-content: flex-start;
		gap: 0.8rem;
		min-height: 0;
		overflow-y: auto;
	}
	.stream {
		display: flex;
		align-items: flex-start;
		gap: 0.75rem;
		min-width: 0;
	}
	.stream + .stream {
		padding-top: 0.75rem;
		border-top: 1px solid var(--color-line);
	}
	.stream-body {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
	}
	.stream-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.5rem;
	}
	.stream-service {
		font-family: var(--font-mono);
		font-size: 0.7rem;
		font-weight: 700;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: var(--sec);
	}
	.stream-pct {
		font-family: var(--font-mono);
		font-size: 0.68rem;
		color: var(--color-label);
		font-variant-numeric: tabular-nums;
	}
	.stream-meta {
		font-family: var(--font-mono);
		font-size: 0.72rem;
		color: var(--color-label);
		line-height: 1.25;
	}
	.stream-title {
		margin: 0.05rem 0 0.2rem;
		color: var(--color-bright);
		font-size: 0.92rem;
		font-weight: 600;
		line-height: 1.25;
		display: -webkit-box;
		line-clamp: 2;
		-webkit-line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.single-title {
		line-height: 1.2;
		display: -webkit-box;
		line-clamp: 2;
		-webkit-line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.stream-more {
		font-family: var(--font-mono);
		font-size: 0.7rem;
		color: var(--acc);
	}
	/* Sans flux, la carte montre ce qui vient de passer et ce qui arrive. */
	.idle {
		display: flex;
		align-items: stretch;
		min-height: 6rem;
		container-type: inline-size;
	}
	.idle-body {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}
	.lists {
		flex: 1;
		min-height: 0;
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
		gap: 0 1.25rem;
		container-type: inline-size;
	}
	/* Trop étroit pour deux colonnes (2 × 10rem + l'écart) : les listes s'empilent, un trait les sépare. */
	@container (width < 21.25rem) {
		.list + .list {
			margin-top: 0.45rem;
			padding-top: 0.45rem;
			border-top: 1px solid var(--color-line);
		}
	}
	/* Téléphone : l'état passe sous « AUCUN STREAM » au lieu de le faire défiler. */
	@media (max-width: 640px) {
		.idle-detail {
			display: block;
			margin-top: 0.15rem;
		}
	}
	.list {
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
	}
	h3 {
		margin: 0 0 0.15rem;
		font-weight: 400;
	}
	/* Une ligne qui ne tient pas passe à la colonne suivante, cachée : jamais de ligne coupée en deux. La hauteur
	   de la carte dit combien de lignes se voient, une au moins : en édition, c'est son minimum. */
	.list ul {
		flex: 1;
		min-height: 1.3rem;
		display: flex;
		flex-flow: column wrap;
		align-content: flex-start;
		margin: 0;
		padding: 0;
		overflow: hidden;
		list-style: none;
	}
	.list li {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.5rem;
		width: 100%;
		min-height: 1.3rem;
	}
	.name {
		flex: 1;
		min-width: 0;
		color: var(--color-bright);
		font-size: 0.85rem;
	}
	/* Qui a regardé, en tête de ligne : court, pour laisser la place au titre. */
	/* La couleur de chaque lecteur : celle de sa marque, à peu près. */
	.mark {
		flex: none;
		width: 0.4rem;
		height: 0.4rem;
		align-self: center;
		background: var(--color-label);
	}
	.mark[data-source='plex'] {
		background: var(--color-warn);
	}
	.mark[data-source='jellyfin'],
	.mark[data-source='emby'] {
		background: var(--color-violet);
	}
	.mark[data-source='silo'] {
		background: var(--sec);
	}
	/* Un nom trop long défile au survol, comme le titre, au lieu d'être coupé. */
	.who {
		flex: 0 1 auto;
		min-width: 0;
		/* Plus large quand la ligne a la place ; le titre en garde toujours la plus grande part. */
		max-width: max(7rem, 35%);
		color: var(--sec);
		font-family: var(--font-mono);
		font-size: 0.68rem;
	}
	.meta {
		flex: none;
		color: var(--color-label);
		font-family: var(--font-mono);
		font-size: 0.68rem;
	}
	.when {
		color: var(--acc);
	}
	/* L'affiche suit la hauteur imposée à la carte. */
	@container card (min-height: 1px) {
		/* Les listes comblent leur part : le texte et l'interligne suivent la place d'une ligne de la plus longue
		   (`--n`), jusqu'à ×1,4 ; la plus courte s'arrête plus haut. Au plus serré, les lignes en trop passent
		   dans la colonne cachée. */
		.list ul {
			container-type: size;
		}
		.list li {
			--f: clamp(0.85rem, 100cqh / var(--n) / 1.7, 1.2rem);
			/* Chaque ligne centrée dans sa part ; le demi-pixel retiré évite qu'un arrondi chasse la dernière. */
			flex-wrap: wrap;
			align-content: center;
			min-height: max(var(--f) * 1.55, 100cqh / var(--n) - 0.5px);
		}
		.list .name {
			font-size: var(--f);
		}
		.list .meta,
		.list .who {
			font-size: calc(var(--f) * 0.8);
		}
		.fit {
			flex: 1;
			min-height: 0;
		}
		.cover {
			width: auto;
			height: clamp(3.5rem, calc(100cqh - 4.6rem), 26rem);
			aspect-ratio: 2 / 3;
		}
	}
</style>
