<script>
	import { autoScroll } from '#lib/fx/auto-scroll.js';
	import { t } from '#lib/i18n/t.js';
	import CardGear from '#lib/ui/CardGear.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import { CARD_FIELDS, hiddenOf } from '#lib/widgets/fields.js';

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
</script>

<Panel label={t('COMPTEURS')} {status} hasData={!!data} flush class="!flex-row !flex-wrap !gap-0">
	{#if onhide}
		<!-- Sans en-tête, la roue se tient dans le coin de la carte, au survol ou au clavier. -->
		<div class="gear-spot"><CardGear title={t('Compteurs')} {fields} {hidden} {onhide} /></div>
	{/if}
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
</Panel>

<style>
	.gear-spot {
		position: absolute;
		top: 0.25rem;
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
	.item {
		flex: 1 1 8rem;
		min-width: 0;
		padding: 0.9rem 1.1rem;
		border-right: 1px solid var(--color-line-soft);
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
	.item:last-child {
		border-right: 0;
	}
	/* Sur le plateau, les compteurs restent sur une ligne : une carte plus étroite les resserre, et leurs chiffres
	   suivent la hauteur comme la largeur, au lieu de passer à la ligne et de demander deux fois plus de hauteur.
	   Le détail cède sa place sur une carte basse. */
	@container card (min-height: 1px) {
		:global(.panel-body):has(> .item) {
			flex-wrap: nowrap !important;
		}
		.item {
			/* Selon leur contenu : « livres audio » prend plus de place que « films », et rien ne défile avant l'heure. */
			flex: 1 1 auto;
			align-self: center;
			padding: 0.3rem clamp(0.45rem, 1.6cqi, 1.1rem);
		}
		.value {
			font-size: clamp(1.1rem, min(34cqh, 5.5cqi), 3.6rem);
		}
	}
	@container card (max-height: 6.5rem) {
		.sub {
			display: none;
		}
	}
</style>
