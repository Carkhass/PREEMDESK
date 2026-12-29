<script>
	import { barWidth, percent } from '#lib/format.js';
	import { t } from '#lib/i18n/t.js';
	import CardGear from '#lib/ui/CardGear.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import ServiceLogo from '#lib/ui/ServiceLogo.svelte';
	import { CARD_FIELDS, hiddenOf } from '../fields.js';
	import { COLUMN_GAP_REM, columnsIn, guestColumns } from './columns.js';
	import { logoOf } from '../services/logos.js';

	/** @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading', options?: { hide?: string[], logos?: boolean }, onhide?: (hide: string[]) => Promise<string> }} */
	let { data, status, options = {}, onhide } = $props();
	const hidden = $derived(hiddenOf('guests', options.hide));
	// Plusieurs hyperviseurs réunis : chaque groupe d'invités sous le nom de son hôte.
	const grouped = $derived((data?.hosts?.length ?? 0) + (data?.offline?.length ?? 0) > 1);
	/** Large, la carte range ses invités en colonnes : ceux qui défilaient tiennent à côté. */
	let width = $state(0);
	const columns = $derived.by(() => {
		if (!data) return [];
		const rem = width ? parseFloat(getComputedStyle(document.documentElement).fontSize) || 16 : 16;
		return guestColumns(/** @type {any[]} */ (data.guests), columnsIn(width / rem), {
			titled: grouped,
			offline: data.offline?.length ?? 0
		});
	});
</script>

{#snippet gear()}
	<CardGear title={t('Invités')} fields={CARD_FIELDS['guests']} {hidden} {onhide} />
{/snippet}

<Panel
	tagAction={onhide ? gear : undefined}
	tag={t('INVITÉS')}
	source={data?.source}
	{status}
	hasData={!!data}
	class="!gap-0"
>
	{#snippet aside()}
		<span class="font-mono text-[.7rem] text-green"
			>{t('{up}/{total} actifs', {
				up: data.guests.filter((/** @type {any} */ g) => g.status !== 'stopped').length,
				total: data.guests.length
			})}</span
		>
	{/snippet}

	<div
		class="columns mt-1 min-h-0 flex-1 overflow-y-auto"
		style="--columns:{columns.length};--gap-columns:{COLUMN_GAP_REM}rem"
		bind:offsetWidth={width}
	>
		{#each columns as column, c (c)}
			<div class="column">
				{#if c === 0}
					{#each data.offline ?? [] as host (host)}
						<p class="host cw-socle font-mono text-micro">
							<span class="text-bright">{host.toUpperCase()}</span>
							<span class="text-red">· {t('HORS LIGNE')}</span>
						</p>
					{/each}
				{/if}
				{#each column as { title, guests } (title)}
					<div class="block" class:cw-socle={title !== null} style="--rows:{guests.length}">
						{#if title !== null}
							<h3 class="host font-mono text-micro text-bright">{title.toUpperCase()}</h3>
						{/if}
						<ul class="m-0 list-none p-0">
							{#each guests as guest (guest.id)}
								<li data-search>
									<a
										href={guest.href ?? data.href}
										class="row"
										class:logos={options.logos}
										class:stopped={guest.status === 'stopped'}
										target="_blank"
										rel="noopener noreferrer"
									>
										<span class="font-mono text-[.72rem] text-acc">{guest.id}</span>
										{#if options.logos}
											<ServiceLogo
												id={logoOf(
													guest,
													['VM', 'LXC'].includes(guest.kind) ? 'machine' : 'service'
												)}
											/>
										{/if}
										<span class="min-w-0">
											<!-- Étroite, la ligne passe à la ligne : ni nom coupé, ni défilement en largeur. -->
											<span class="flex flex-wrap items-baseline gap-x-2">
												<span
													class="min-w-0 leading-tight font-semibold [overflow-wrap:anywhere] text-bright"
													>{guest.name}</span
												>
												<!-- Ce qu'une source ne donne pas (Unraid : ni cœurs ni mémoire par invité) n'est pas affiché. -->
												<span class="font-mono text-micro text-label"
													>{[
														guest.kind,
														guest.cores
															? t({ one: '{n} cœur', other: '{n} cœurs' }, { n: guest.cores })
															: null,
														guest.mem,
														guest.status === 'stopped' ? t('arrêté') : null
													]
														.filter(Boolean)
														.join(' · ')}</span
												>
											</span>
											{#if (guest.cpu !== null || guest.memPct !== null) && !hidden.has('gauges')}
												<span class="gauges font-mono text-micro text-label">
													<span>{t('{label} :', { label: 'RAM' })}</span>
													<span
														class="cw-seg"
														style="--c:var(--sec)"
														role="img"
														aria-label="{Math.round(guest.memPct)} %"
														title="RAM {Math.round(guest.memPct)} %"
													>
														<span style="width:{barWidth(guest.memPct)}"></span>
													</span>
													<span>{t('{label} :', { label: 'CPU' })}</span>
													<span class="value text-data text-bright">{percent(guest.cpu)}</span>
												</span>
											{/if}
										</span>
									</a>
								</li>
							{/each}
						</ul>
					</div>
				{/each}
			</div>
		{/each}
	</div>
</Panel>

<style>
	/* Les lignes se partagent la hauteur de la carte, sans vide en bas. */
	.columns {
		display: grid;
		grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
		column-gap: var(--gap-columns);
	}
	.column,
	.block,
	.block ul {
		display: flex;
		flex-direction: column;
	}
	.column {
		gap: 0.5rem;
	}
	/* Un socle par hyperviseur, haut comme son nombre de lignes : elles gardent toutes la même hauteur. */
	.block {
		flex: var(--rows) 0 auto;
	}
	.block ul {
		flex: 1 0 auto;
	}
	li {
		flex: 1 0 auto;
		display: flex;
	}
	.host {
		display: flex;
		gap: 0.4rem;
		margin: 0;
		font-weight: inherit;
		letter-spacing: 0.12em;
	}
	.row {
		flex: 1;
		min-width: 0;
		display: grid;
		grid-template-columns: 2.2rem minmax(0, 1fr);
		align-items: center;
		gap: 0.6rem;
		min-height: var(--hit);
		border-bottom: 1px solid var(--color-line-soft);
		color: var(--color-ink);
	}
	.row.logos {
		grid-template-columns: 1.6rem auto minmax(0, 1fr);
		gap: 0.5rem;
	}
	.row.stopped {
		--logo: var(--color-label);
	}
	.gauges {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin-top: 0.15rem;
	}
	.gauges .cw-seg {
		flex: 1;
		min-width: 0;
	}
	.value {
		width: 2.6rem;
		text-align: right;
	}
	li:last-child .row {
		border-bottom: 0;
	}
	.row:hover {
		background: rgb(255 255 255 / 0.04);
	}
</style>
