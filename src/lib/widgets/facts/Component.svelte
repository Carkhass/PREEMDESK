<script>
	import { locale, t } from '#lib/i18n/t.js';
	import CardGear from '#lib/ui/CardGear.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import { decode } from '#lib/fx/decode.js';
	import { fitText } from '#lib/fx/fit-text.js';
	import { glitchSection } from '#lib/fx/glitch.js';
	import { createRotation } from '#lib/fx/rotation.svelte.js';
	import { CARD_FIELDS, hiddenOf } from '../fields.js';
	import { alternate, shardCells } from './shard.js';

	/**
	 * Une anecdote du jour et sa puce, ou un événement de ce jour-là et son année en grand, à tour de rôle.
	 * @type {{
	 *   data: { source: string, lang: string, items: import('#lib/providers/facts.js').Fact[] } | null,
	 *   status: 'ok' | 'warn' | 'down' | 'loading',
	 *   options?: { hide?: string[] },
	 *   onhide?: (hide: string[]) => Promise<string>
	 * }}
	 */
	let { data, status, options = {}, onhide } = $props();

	const ROTATE_MS = 45_000;
	const DECODE_MS = 520;

	const hidden = $derived(hiddenOf('facts', options.hide));
	const items = $derived(alternate((data?.items ?? []).filter((item) => !hidden.has(item.kind))));
	const rotation = createRotation(
		() => items.length,
		ROTATE_MS,
		() => stage
	);
	const fact = $derived(items[rotation.at]);
	const siblings = $derived(items.filter((item) => item.kind === fact?.kind));
	const cells = $derived(fact?.kind === 'dyk' ? shardCells(fact.title || fact.text) : []);
	const ago = $derived(fact?.year ? new Date().getFullYear() - fact.year : 0);
	const today = $derived(
		new Date().toLocaleDateString(locale(), { day: 'numeric', month: 'short' }).toUpperCase()
	);

	/** Largeur de la carte en rem : étroite, son étiquette et ses boutons doivent tenir sur une ligne. */
	let width = $state(0);
	const rems = $derived(
		width ? width / (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) : 99
	);
	/** @type {HTMLElement | undefined} */
	let stage = $state();
	/** Le texte pendant son décodage, sinon rien : le vrai s'affiche. */
	let decoding = $state('');
	let shownText = '';
	$effect(() => {
		const text = fact?.text ?? '';
		const year = fact?.year;
		if (!stage || !text || text === shownText) return;
		const first = !shownText;
		shownText = text;
		if (first || stage.closest('.still') || matchMedia('(prefers-reduced-motion: reduce)').matches)
			return;
		if (year) return glitchSection(stage);
		const stop = decode(text, DECODE_MS, (value) => (decoding = value === text ? '' : value));
		return () => {
			stop();
			decoding = '';
		};
	});
</script>

{#snippet actions()}
	{#if items.length > 1}<button
			type="button"
			class="cw-card-action"
			class:arrow={rems < 26}
			aria-label={t('SUIVANT')}
			onclick={() => rotation.go(rotation.at + 1)}>{rems < 26 ? '▸' : t('SUIVANT')}</button
		>{/if}
	{#if onhide}<CardGear title={t('Culture')} fields={CARD_FIELDS['facts']} {hidden} {onhide} />{/if}
{/snippet}
{#snippet aside()}
	<span class="cw-label count"
		>{fact?.year
			? t({ one: 'il y a {n} an', other: 'il y a {n} ans' }, { n: ago })
			: fact
				? `${siblings.indexOf(fact) + 1} / ${siblings.length}`
				: ''}</span
	>
{/snippet}

<Panel
	tag={fact?.year ? t('CE JOUR-LÀ') : t('CULTURE')}
	source={fact?.year ? today : rems < 21 ? undefined : t('Wikipédia')}
	{status}
	hasData={!!data}
	tagAction={actions}
	aside={rems < 26 ? undefined : aside}
>
	<!-- svelte-ignore a11y_no_static_element_interactions (survoler ou lire la carte la retient, rien de plus) -->
	<div
		class="facts"
		bind:clientWidth={width}
		data-search
		onpointerenter={() => rotation.hold(true)}
		onpointerleave={() => rotation.hold(false)}
		onfocusin={() => rotation.hold(true)}
		onfocusout={() => rotation.hold(false)}
	>
		{#if fact}
			<div class="stage" class:dated={!!fact.year} bind:this={stage}>
				{#if fact.kind === 'dyk'}
					<svg class="shard" viewBox="0 0 150 226" aria-hidden="true">
						<path class="chip" d="M8 1H118L149 32V225H32L1 194V8Z" />
						<path class="glare" d="M14 9H114L141 36V120L9 60V14Z" />
						<path class="marks" d="M24 26H92M24 34H70" />
						<path class="corner" d="M112 20l18 18" />
						{#each cells as cell (cell.y * 8 + cell.x)}
							<rect
								x={20 + cell.x * 14}
								y={56 + cell.y * 14}
								width="11"
								height="11"
								fill="var(--{cell.tone})"
								opacity={cell.level}
							/>
						{/each}
						<path
							class="pins"
							d="M46 214v-12M60 214v-12M74 214v-12M88 214v-12M102 214v-12M116 214v-12M130 214v-12"
						/>
					</svg>
				{/if}
				<div class="story" {@attach fitText(fact.text, fact.year ? 1.85 : 1.45)}>
					{#if fact.year}<span class="year cw-fill-text">{fact.year}</span>{/if}
					<div class="words">
						{#if fact.title && !fact.year}
							{#if fact.href}<a
									class="subject font-mono"
									href={fact.href}
									target="_blank"
									rel="noopener noreferrer">{fact.title} ↗</a
								>{:else}<span class="subject font-mono">{fact.title}</span>{/if}
						{/if}
						<p lang={data?.lang}>
							{decoding || fact.text}{#if fact.year && fact.href}&nbsp;<a
									class="more"
									href={fact.href}
									target="_blank"
									rel="noopener noreferrer"
									aria-label={t('Lire {title} sur Wikipédia', { title: fact.title })}>↗</a
								>{/if}
						</p>
					</div>
				</div>
			</div>
			{#if fact.year && siblings.length > 1}
				<div class="years cw-chain" role="group" aria-label={t('Année')}>
					{#each siblings as item (item.text)}
						<button
							type="button"
							class="cw-chain-item"
							aria-pressed={item === fact}
							onclick={() => rotation.go(items.indexOf(item))}>{item.year}</button
						>
					{/each}
				</div>
			{:else if siblings.length > 1}
				<span class="progress" aria-hidden="true"
					><span style="width:{((siblings.indexOf(fact) + 1) / siblings.length) * 100}%"
					></span></span
				>
			{/if}
		{:else}
			<p class="cw-label m-0">{t('Rien à raconter aujourd’hui.')}</p>
		{/if}
	</div>
</Panel>

<style>
	.arrow {
		font-size: 1.05rem;
	}
	.count {
		white-space: nowrap;
	}
	.facts {
		display: flex;
		flex: 1 1 auto;
		flex-direction: column;
		gap: 0.6rem;
		min-width: 0;
		min-height: 0;
		height: 100%;
		overflow: hidden;
		container-type: inline-size;
	}
	.stage {
		display: flex;
		flex: 1 1 0;
		gap: 1.4rem;
		align-items: stretch;
		min-height: 0;
		overflow: hidden;
	}
	/* Hors du plateau et hors PULSE (mobile empilé), rien ne donne sa hauteur à la carte : elle la choisit. */
	:global(.mobile-stack) .stage {
		min-height: 7rem;
	}
	.shard {
		display: none;
		flex: none;
		height: 13rem;
		filter: var(
			--no-glow,
			drop-shadow(0 0 0.75rem color-mix(in srgb, var(--acc) 35%, transparent))
		);
	}
	:global(.plateau-cell) .shard {
		height: min(100%, 15rem);
	}
	.chip {
		fill: color-mix(in srgb, var(--acc) 9%, #050507);
		stroke: var(--acc);
		stroke-width: 2;
	}
	.glare {
		fill: #fff;
		opacity: 0.06;
	}
	.marks {
		stroke: var(--sec);
		stroke-width: 3;
	}
	.corner {
		stroke: var(--acc);
		stroke-width: 4;
	}
	.pins {
		stroke: var(--acc);
		stroke-width: 6;
	}
	/* La taille du texte vient de `fitText` ; tout est en em. `safe` : trop long, il défile depuis son début. */
	.story {
		display: flex;
		flex: 1 1 0;
		flex-direction: column;
		justify-content: safe center;
		gap: 0.35em;
		align-self: stretch;
		min-width: 0;
		min-height: 0;
		max-height: 100%;
		overflow-y: auto;
	}
	.words {
		display: flex;
		flex-direction: column;
		gap: 0.3em;
		min-width: 0;
	}
	.subject {
		align-self: flex-start;
		color: var(--acc);
		font-size: max(0.5em, 0.72rem);
		font-weight: 700;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		overflow-wrap: anywhere;
	}
	.subject:is(a):hover,
	.more:hover {
		color: #fff;
	}
	p {
		margin: 0;
		color: var(--color-bright);
		font-weight: 600;
		line-height: 1.22;
		overflow-wrap: break-word;
	}
	.more {
		color: var(--acc);
	}
	.year {
		align-self: flex-start;
		font-size: 4.6em;
		font-weight: 700;
		line-height: 0.86;
		letter-spacing: -0.02em;
	}
	.years {
		flex: none;
		flex-wrap: nowrap;
		overflow: hidden;
	}
	.progress {
		flex: none;
		height: 4px;
		background: var(--color-line);
	}
	.progress > span {
		display: block;
		height: 100%;
		background: var(--acc-fill);
	}
	@container (min-width: 25rem) {
		.shard {
			display: block;
		}
	}
	/* Basse : l'année à côté du texte, sans la rangée des autres. */
	@container card (max-height: 12rem) {
		.shard,
		.years,
		.progress {
			display: none;
		}
		.dated .story {
			flex-direction: row;
			align-items: center;
			justify-content: flex-start;
			gap: 0.7em;
		}
		.year {
			flex: none;
			align-self: center;
			font-size: 2.6em;
		}
	}
	/* Étroite : la rangée des années ne tiendrait pas entière. */
	@container (max-width: 25rem) {
		.years {
			display: none;
		}
	}
</style>
