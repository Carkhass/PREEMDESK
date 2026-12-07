<script>
	import { locale, t } from '#lib/i18n/t.js';
	import { formatApi } from '#lib/providers/api.js';
	import { autoScroll } from '#lib/fx/auto-scroll.js';
	import CardGear from '#lib/ui/CardGear.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import ApiFields from './ApiFields.svelte';

	/**
	 * La carte générée : les champs choisis d'une API JSON, en chiffres (une case par champ) ou en liste (un tableau
	 * de la réponse, une ligne par élément). Le choix se fait dans sa roue crantée, CHAMPS, ou dans le YAML.
	 * @type {{
	 *   data: any,
	 *   status: 'ok' | 'warn' | 'down' | 'loading',
	 *   options?: { title?: string, view?: string, list?: string, fields?: { path: string, label?: string, format?: string }[], alert?: { path: string, op: string, value: string | number | boolean, message?: string } },
	 *   onfields?: (choice: Record<string, unknown>) => Promise<string>
	 * }}
	 */
	let { data, status, options = {}, onfields } = $props();

	const fields = $derived(Array.isArray(options.fields) ? options.fields : []);
	const isList = $derived(options.view === 'list');
	const rows = $derived(isList ? (data?.lists?.[options.list ?? '']?.rows ?? []) : []);
	const total = $derived(isList ? data?.lists?.[options.list ?? '']?.total : null);
	/** La condition d'alerte de la carte, remplie : son champ en rouge, et EN DÉFAUT dans le titre. */
	const failing = $derived(!!options.alert && (data?.failing ?? []).includes(options.alert.path));
	/** @param {{ path: string, label?: string }} field */
	const labelOf = (field) => field.label || field.path.split('.').at(-1) || field.path;

	/** @type {ApiFields | undefined} */
	let picker = $state();
</script>

{#snippet gear()}
	<CardGear title={t('Carte API')}>
		<button type="button" class="pick font-mono" onclick={() => picker?.open()}
			>{t('CHAMPS…')}</button
		>
	</CardGear>
{/snippet}

<Panel
	tag={(options.title || 'API').toUpperCase()}
	source={data?.source}
	{status}
	hasData={!!data}
	tagAction={onfields && data?.source ? gear : undefined}
>
	{#snippet aside()}
		{#if failing}
			<span
				class="cw-warn-text font-mono text-[.7rem] whitespace-nowrap"
				title={t('Condition : {path} {op} {value}', {
					path: options.alert?.path,
					op: options.alert?.op,
					value: options.alert?.value
				})}>{t('EN DÉFAUT')}</span
			>
		{/if}
		{#if typeof total === 'number'}
			<span class="font-mono text-[.7rem] whitespace-nowrap text-label"
				><b class="text-bright">{total.toLocaleString(locale())}</b>
				{t({ one: 'élément', other: 'éléments' }, { n: total })}</span
			>
		{/if}
	{/snippet}

	{#if !fields.length}
		<p class="empty font-mono text-label">
			{onfields
				? t('Aucun champ choisi : roue crantée, CHAMPS…')
				: t('Aucun champ choisi : options.fields dans le YAML.')}
		</p>
	{:else if isList}
		<div
			class="wrap font-mono"
			style="--grid:minmax(0, 1.6fr){' minmax(0, 1fr)'.repeat(fields.length - 1)}"
		>
			<div class="row head cw-label" aria-hidden="true">
				{#each fields as field (field.path)}<span>{labelOf(field)}</span>{/each}
			</div>
			<ul class="list">
				{#each rows as row, i (i)}
					<li class="row" data-search>
						{#each fields as field, j (field.path)}
							{@const text = formatApi(row[field.path], field.format)}
							{#if j}<span class="cell">{text}</span>{:else}<span
									class="cell first cw-clip"
									use:autoScroll={text}><span>{text}</span></span
								>{/if}
						{/each}
					</li>
				{:else}
					<li class="text-label">{t('Liste vide.')}</li>
				{/each}
			</ul>
		</div>
	{:else}
		<div class="frame">
			<dl class="numbers" style="--n:{fields.length}">
				{#each fields as field (field.path)}
					<div class="number" data-search>
						<dt class="cw-label">{labelOf(field)}</dt>
						<dd class="value" class:bad={failing && field.path === options.alert?.path}>
							{formatApi(data?.values?.[field.path], field.format)}
						</dd>
					</div>
				{/each}
			</dl>
		</div>
	{/if}
</Panel>

{#if onfields && data?.source}
	<ApiFields bind:this={picker} source={data.source} {options} {onfields} />
{/if}

<style>
	.empty {
		margin: auto;
		font-size: 0.75rem;
		text-align: center;
	}
	/*
	 * Les chiffres : des cases de 8,5 rem au moins, qui se partagent la carte. Le cadre mesure la place : le nombre de
	 * colonnes suit sa largeur (mêmes seuils que la grille), celui des rangées en découle, et le chiffre prend la
	 * taille que sa case permet, en hauteur comme en largeur. Tout en CSS, que la mesure du mode édition voit.
	 */
	.frame {
		flex: 1;
		display: flex;
		min-height: 0;
		container-type: size;
	}
	.numbers {
		--cols: 1;
		--rows: round(up, calc(var(--n) / var(--cols)), 1);
		flex: 1;
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(8.5rem, 1fr));
		gap: 0.75rem;
		align-content: space-evenly;
		min-height: 0;
		margin: 0;
		/* Trop de cases pour une carte trop petite : elles défilent, comme une liste. */
		overflow-y: auto;
	}
	@container (min-width: 17.75rem) {
		.numbers {
			--cols: 2;
		}
	}
	@container (min-width: 27rem) {
		.numbers {
			--cols: 3;
		}
	}
	@container (min-width: 36.25rem) {
		.numbers {
			--cols: 4;
		}
	}
	@container (min-width: 45.5rem) {
		.numbers {
			--cols: 5;
		}
	}
	@container (min-width: 54.75rem) {
		.numbers {
			--cols: 6;
		}
	}
	.number {
		min-width: 0;
	}
	.value.bad {
		color: var(--color-warn);
	}
	.number dt {
		font-size: 0.62rem;
		overflow-wrap: anywhere;
	}
	.value {
		margin: 0;
		color: var(--color-bright);
		font-family: var(--font-display, inherit);
		font-size: clamp(
			0.95rem,
			min(calc((100cqh / var(--rows) - 2rem) * 0.6), calc(100cqw / min(var(--cols), var(--n)) / 7)),
			3rem
		);
		font-weight: 600;
		line-height: 1.1;
		overflow-wrap: anywhere;
	}
	.wrap {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-height: 0;
	}
	.list {
		flex: 1;
		min-height: 0;
		margin: 0;
		padding: 0;
		list-style: none;
		overflow-y: auto;
	}
	.row {
		display: grid;
		grid-template-columns: var(--grid);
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
		overflow-wrap: anywhere;
	}
	.head > span:not(:first-child),
	.cell:not(.first) {
		text-align: right;
	}
	.cell {
		color: var(--color-bright);
		overflow-wrap: anywhere;
	}
	.first {
		color: var(--color-ink);
	}
	.pick {
		min-height: 2.75rem;
		padding: 0 0.75rem;
		color: var(--acc);
		background: transparent;
		border: 1px solid currentColor;
		cursor: pointer;
	}
</style>
