<script>
	import { getContext } from 'svelte';
	import { CONFIG_EDITS } from '#lib/ui/panel-context.js';
	import CategoryMenu from './CategoryMenu.svelte';
	import { formatBytes, formatRate } from '#lib/format.js';
	import { elapsedLabel } from '#lib/freshness.js';
	import { autoScroll } from '#lib/fx/auto-scroll.js';
	import { t } from '#lib/i18n/t.js';
	import CardGear from '#lib/ui/CardGear.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import { CARD_FIELDS, hiddenOf } from '../fields.js';

	/** @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading', options?: { hide?: string[] }, onhide?: (hide: string[]) => Promise<string> }} */
	let { data, status, options = {}, onhide } = $props();
	const masked = $derived(hiddenOf('downloads', options.hide));

	const edits = /** @type {import('#lib/ui/panel-context.js').ConfigEdits | undefined} */ (
		getContext(CONFIG_EDITS)
	);
	const menuId = $props.id();
	/** @type {HTMLElement | undefined} */
	let trigger = $state();
	let busy = $state(false);
	let problem = $state('');
	const categories = $derived(data?.categories ?? []);
	const hidden = $derived(data?.hidden ?? []);
	/** Les données de démonstration n'ont rien à régler : aucune source à écrire. */
	const settable = $derived(Boolean(edits?.enabled && data?.doneCount));
	const shownCount = $derived(
		categories.filter((/** @type {string} */ c) => !hidden.includes(c)).length
	);

	/** @param {string} category */
	async function toggleCategory(category) {
		const next = hidden.includes(category)
			? hidden.filter((/** @type {string} */ c) => c !== category)
			: [...hidden, category];
		await saveDone({ categories: next });
	}

	/** @param {{ categories?: string[], count?: number }} change */
	async function saveDone(change) {
		busy = true;
		problem = '';
		problem = (await edits?.save({ downloadsDone: { source: data.source, ...change } })) ?? '';
		busy = false;
	}

	/** @param {number} progress De 0 à 1 : jamais 100 % tant que ce n'est pas fini. */
	const percentOf = (progress) => `${Math.floor(progress * 100)} %`;
</script>

{#snippet title(/** @type {string} */ name)}
	<span class="name cw-clip" use:autoScroll={name}><span>{name}</span></span>
{/snippet}

{#snippet head(/** @type {string} */ label, /** @type {number} */ count)}
	<h3 class="cw-label head">{label} <b>{count}</b></h3>
{/snippet}

{#snippet gear()}
	<CardGear
		title={t('Téléchargements')}
		fields={CARD_FIELDS['downloads']}
		hidden={masked}
		{onhide}
	/>
{/snippet}

<Panel
	tagAction={onhide ? gear : undefined}
	tag={t('TÉLÉCHARGEMENTS')}
	source={data?.source}
	{status}
	hasData={!!data}
>
	{#snippet aside()}
		<span class="font-mono text-[.7rem] whitespace-nowrap text-label">
			↓ {formatRate(data.down)} · ↑ {formatRate(data.up)}
		</span>
	{/snippet}

	<div class="groups font-mono">
		{#if !masked.has('active')}
			<div class="group">
				{@render head(t('En cours'), data.activeCount)}
				{#if data.active.length}
					<ul class="active">
						{#each data.active as item (item.id)}
							<!-- La ligne se remplit : la progression tient lieu de barre. -->
							<li
								class="row"
								style="--progress:{item.progress * 100}%"
								title={item.eta === null
									? t('Durée inconnue')
									: t('Reste {duration}', { duration: elapsedLabel(item.eta * 1000) })}
								data-search
							>
								{@render title(item.name)}
								<span class="value">{percentOf(item.progress)}</span>
								<span class="cell">{formatRate(item.speed)}</span>
								<span class="cell eta">
									<span class="sr-only">{t('reste')} </span>{item.eta === null
										? '∞'
										: elapsedLabel(item.eta * 1000)}
								</span>
							</li>
						{/each}
					</ul>
				{:else}
					<p class="none">{t('Rien en cours.')}</p>
				{/if}
			</div>
		{/if}

		{#if !masked.has('stalled')}
			<div class="group">
				{@render head(t('Bloqués'), data.stalledCount)}
				{#if data.stalled.length}
					<ul>
						{#each data.stalled as item (item.id)}
							{@const state = item.broken ? t('en erreur') : t('bloqué')}
							<li class="row" class:old={item.old} class:broken={item.broken} data-search>
								{@render title(item.name)}
								<span class="value">{percentOf(item.progress)}</span>
								<span
									class="cell since"
									title={t('{state} depuis {age}', { state, age: elapsedLabel(item.agoMs) })}
								>
									<span class="sr-only">{t('{state} depuis ', { state })}</span>{elapsedLabel(
										item.agoMs
									)}
								</span>
							</li>
						{/each}
					</ul>
					{#if data.stalledCount > data.stalled.length}
						<p class="none">{t('+{n} autres', { n: data.stalledCount - data.stalled.length })}</p>
					{/if}
				{:else}
					<p class="none">{t('Aucun.')}</p>
				{/if}
			</div>
		{/if}

		{#if !masked.has('done')}
			<div class="group">
				<h3 class="cw-label head">
					<span class="titled">
						{t('Derniers terminés')}
						{#if settable}
							<button
								bind:this={trigger}
								type="button"
								class="filter"
								popovertarget="{menuId}-categories"
								aria-label={t(
									'Régler les derniers terminés : {max} au plus, {shown} catégories sur {total}',
									{ max: data.doneCount, shown: shownCount, total: categories.length }
								)}
								>{hidden.length ? `${shownCount}/${categories.length}` : t('toutes')}<span
									aria-hidden="true">▾</span
								></button
							>
						{/if}
					</span>
					<b>{data.done.length}</b>
				</h3>
				{#if settable}
					<CategoryMenu
						id="{menuId}-categories"
						anchor={trigger}
						{categories}
						{hidden}
						count={data.doneCount}
						{busy}
						error={problem}
						ontoggle={toggleCategory}
						oncount={(count) => saveDone({ count })}
					/>
				{/if}
				{#if data.done.length}
					<ul>
						{#each data.done as item (item.id)}
							<li class="row" data-search>
								{@render title(item.name)}
								<span class="value">{formatBytes(item.size)}</span>
								<span class="cell" title={t('il y a {age}', { age: elapsedLabel(item.agoMs) })}>
									<span class="sr-only">{t('il y a ')}</span>{elapsedLabel(item.agoMs)}
								</span>
							</li>
						{/each}
					</ul>
				{:else}
					<p class="none">{t('Aucun pour le moment.')}</p>
				{/if}
			</div>
		{/if}
	</div>
</Panel>

<style>
	/* En cours, bloqués, derniers terminés : toujours l'un sous l'autre, quelle que soit la largeur. */
	.groups {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
	.group {
		min-width: 0;
		container-type: inline-size;
	}
	.head {
		display: flex;
		justify-content: space-between;
		margin: 0 0 0.1rem;
		padding-bottom: 0.15rem;
		border-bottom: 1px solid var(--color-line);
		font-weight: 400;
	}
	.titled {
		display: inline-flex;
		align-items: baseline;
		gap: 0.5rem;
	}
	.filter {
		display: inline-flex;
		gap: 0.2rem;
		padding: 0;
		border: 0;
		background: none;
		color: var(--acc);
		font: inherit;
		letter-spacing: inherit;
		text-transform: inherit;
		cursor: pointer;
	}
	.filter:hover,
	.filter:focus-visible {
		text-decoration: underline;
		text-underline-offset: 0.2em;
	}
	.filter:focus-visible {
		outline: 1px dashed currentColor;
		outline-offset: 2px;
	}
	/* Au doigt : 44 px de cible, sans agrandir l'en-tête de la colonne. */
	@media (pointer: coarse) {
		.filter {
			align-items: center;
			min-height: 44px;
			margin-block: -0.9rem;
		}
	}
	.head b {
		color: var(--color-bright);
		font-weight: 700;
	}
	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	/* Une ligne par torrent : le nom prend la place, les valeurs s'alignent en colonnes à droite. Bloqués et
	   terminés : une taille (« 22.1 Go ») et une durée (« 59 min ») au plus, en caractères de la police à chasse fixe. */
	.row {
		--columns: 7ch 6ch;
		position: relative;
		display: grid;
		grid-template-columns: minmax(0, 1fr) var(--columns);
		gap: 0.5rem;
		align-items: center;
		min-height: 1.55rem;
		padding-inline: 0.25rem;
		border-bottom: 1px solid color-mix(in srgb, var(--color-line) 55%, transparent);
		font-size: 0.72rem;
	}
	.row > * {
		position: relative;
	}
	/* En cours : un débit (« 12.4 Mo/s ») à la place de la durée. */
	.active .row {
		--columns: 3.4rem 4.6rem;
	}
	.active .row::before {
		content: '';
		position: absolute;
		inset: 0 auto 0 0;
		width: var(--progress);
		background: color-mix(in srgb, var(--acc) 22%, transparent);
		transition: width 0.4s linear;
	}
	.name {
		color: var(--color-ink);
	}
	/* Le titre du média ouvre le nom du torrent : il reste visible, et le nom ne défile qu'au survol. */
	@media (hover: hover) {
		.row :global(.cw-clip.run > *) {
			animation: none;
		}
		.row:hover :global(.cw-clip.run > *) {
			animation: cw-marquee var(--marquee-time, 3s) ease-in-out infinite alternate;
		}
	}
	.value,
	.cell {
		font-variant-numeric: tabular-nums;
		text-align: right;
		white-space: nowrap;
	}
	.value {
		color: var(--color-bright);
	}
	.cell {
		color: var(--color-label);
	}
	.eta {
		display: none;
	}
	@container (min-width: 26rem) {
		.active .row {
			--columns: 3.4rem 4.6rem 3.6rem;
		}
		.eta {
			display: block;
		}
	}
	.since {
		color: var(--color-bright);
	}
	.old .value,
	.old .since {
		color: var(--color-warn);
	}
	.broken .value,
	.broken .since {
		color: var(--color-red);
	}
	.none {
		margin: 0.25rem 0 0;
		color: var(--color-label);
		font-size: 0.66rem;
	}
	@media (prefers-reduced-motion: reduce) {
		.active .row::before {
			transition: none;
		}
	}
</style>
