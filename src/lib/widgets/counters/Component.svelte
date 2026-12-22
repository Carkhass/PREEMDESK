<script>
	import { autoScroll } from '#lib/fx/auto-scroll.js';
	import { t } from '#lib/i18n/t.js';
	import CardGear from '#lib/ui/CardGear.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import { CARD_FIELDS, hiddenOf } from '#lib/widgets/fields.js';
	import { counterColumns } from './columns.js';

	/**
	 * @type {{
	 *   data: any,
	 *   status: 'ok' | 'warn' | 'down' | 'loading',
	 *   options?: { compact?: boolean, hide?: string[] },
	 *   onhide?: (hide: string[]) => Promise<string>
	 * }}
	 */
	let { data, status, options = {}, onhide } = $props();
	const hidden = $derived(hiddenOf('counters', options.hide));
	const items = $derived(
		(data?.items ?? []).filter((/** @type {any} */ item) => !hidden.has(item.key))
	);
	/** La roue ne propose que les cases que la carte a, y compris celles qu'elle masque. */
	const fields = $derived(
		CARD_FIELDS.counters.filter(
			([key]) =>
				key === 'details' || (data?.items ?? []).some((/** @type {any} */ item) => item.key === key)
		)
	);
	let width = $state(0);
	let height = $state(0);
	/** Sur le plateau, la grille suit la forme de la carte ; dans la pile d'un écran étroit, la largeur seule. */
	const cols = $derived(counterColumns(items.length, width, height));
</script>

<Panel label={t('COMPTEURS')} {status} hasData={!!data} flush class="!gap-0">
	{#if onhide}
		<!-- Sans en-tête, la roue se tient dans le coin de la carte, au survol ou au clavier. -->
		<div class="gear-spot"><CardGear title={t('Compteurs')} {fields} {hidden} {onhide} /></div>
	{/if}
	<div class="items" style="--cols:{cols}" bind:clientWidth={width} bind:clientHeight={height}>
		{#each items as item (item.key)}
			<div class="item" class:compact={options.compact} data-search>
				<!-- Un libellé ou un détail trop long pour sa colonne défile, comme partout. -->
				<div class="cw-label cw-clip" use:autoScroll={item.label}><span>{item.label}</span></div>
				<div class="value font-mono leading-[1.1] font-medium" style="color:{item.color}">
					{item.value}
				</div>
				{#if !options.compact && !hidden.has('details')}
					<div class="sub cw-clip font-mono text-[.7rem] text-label" use:autoScroll={item.sub}>
						<span>{item.sub}</span>
					</div>
				{/if}
			</div>
		{/each}
	</div>
</Panel>

<style>
	.gear-spot {
		position: absolute;
		top: calc(var(--line-top, 0px) + 0.25rem);
		right: 0.25rem;
		z-index: 2;
		opacity: 0;
		transition: opacity 0.15s;
	}
	:global(:hover) > .gear-spot,
	.gear-spot:focus-within,
	.gear-spot:has(:global([aria-expanded='true'])) {
		opacity: 1;
	}
	@media (hover: none) {
		.gear-spot {
			opacity: 1;
		}
	}
	/* Les traits entre les cases : à gauche et en haut de chacune, ceux du bord passent sous le cadre. */
	.items {
		display: flex;
		flex-wrap: wrap;
		margin: -1px 0 0 -1px;
		overflow: hidden;
	}
	.item {
		flex: 1 1 8rem;
		min-width: 0;
		padding: 0.9rem 1.1rem;
		border-left: 1px solid var(--color-line-soft);
		border-top: 1px solid var(--color-line-soft);
	}
	/* Les chiffres ne sont pas encadrés : le halo passe par le texte. */
	.value {
		font-size: 2rem;
		text-shadow: var(
			--no-glow,
			0 0 calc(0.7rem * var(--glow))
				color-mix(in srgb, currentColor min(100%, 40% * var(--glow)), transparent)
		);
	}
	.compact {
		padding-block: 0.5rem;
	}
	.compact .value {
		font-size: 1.4rem;
	}
	/* Sur le plateau, les cases se rangent en `--cols` colonnes (`counterColumns`) et remplissent toute la carte :
	   la dernière ligne s'étire, et chaque chiffre suit la taille de sa case. Le détail cède sa place dans une case
	   basse. */
	@container card (min-height: 1px) {
		.items {
			flex: 1;
			min-height: 0;
			align-content: stretch;
		}
		.item {
			flex: 1 1 calc(100% / var(--cols) - 1px);
			container: counter / size;
			display: flex;
			flex-direction: column;
			justify-content: center;
			padding: 0.3rem clamp(0.45rem, 1.6cqi, 1.1rem);
		}
		.value {
			font-size: clamp(1.1rem, min(36cqh, 22cqi), 4.5rem);
		}
	}
	@container counter (max-height: 4.5rem) {
		.sub {
			display: none;
		}
	}
</style>
