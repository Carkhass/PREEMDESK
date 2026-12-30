<script>
	import { autoScroll } from '#lib/fx/auto-scroll.js';
	import { t } from '#lib/i18n/t.js';

	/**
	 * Puce d'alerte critique pour l'en-tête mobile / empilé (<= 1180 px, Maquette C).
	 * Se place à côté des réglages sans déplacer le logo ni les boutons, et se réduit
	 * automatiquement à « × N » quand la place mesurée manque (aucun seuil fixe en px).
	 * @type {{
	 *   phase: 'none' | 'live' | 'seen' | 'back',
	 *   open: boolean,
	 *   count: number,
	 *   name: string,
	 *   backText: string,
	 *   still?: boolean,
	 *   ontoggle: () => void,
	 *   triggerEl?: HTMLButtonElement | undefined
	 * }}
	 */
	let {
		phase,
		open,
		count,
		name,
		backText,
		still = false,
		ontoggle,
		triggerEl = $bindable()
	} = $props();

	/** @type {HTMLSpanElement | undefined} */
	let probeEl = $state();
	let compact = $state(false);

	function measureFit() {
		const btn = triggerEl;
		if (!btn || !probeEl) return;
		const head = btn.closest('.head');
		if (!head) return;
		const cs = getComputedStyle(head);
		const innerW = head.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
		if (innerW <= 0) return;
		const colGap = parseFloat(cs.columnGap) || 0;

		const identity = head.querySelector('.identity');
		const actions = head.querySelector('.actions');
		const clock = head.querySelector('.clock-block');
		const titleSpan = identity?.querySelector('.title-face .title > span');
		const greetEl = identity?.querySelector('.greet-word');
		const identityW = Math.max(
			identity ? Math.ceil(identity.getBoundingClientRect().width) : 0,
			titleSpan ? Math.ceil(titleSpan.getBoundingClientRect().width) : 0,
			greetEl ? Math.ceil(greetEl.scrollWidth) : 0
		);
		const isPhone = typeof window !== 'undefined' && window.innerWidth <= 640;
		const rightEl = isPhone ? actions : clock;
		const rightW = rightEl ? Math.ceil(rightEl.getBoundingClientRect().width) : 0;

		// Rangée 1 compte 3 blocs (.identity, puce, horloge ou .actions) séparés par 2× column-gap.
		const available = innerW - identityW - rightW - 2 * colGap - 14;
		const needed = Math.ceil(probeEl.getBoundingClientRect().width);
		// Garde-fou DOM : si le bloc de droite (horloge ou boutons) est passé sous la ligne du logo, réduire aussitôt.
		const wrapped =
			!!identity &&
			!!rightEl &&
			rightEl.getBoundingClientRect().top >= identity.getBoundingClientRect().bottom - 4;
		compact = wrapped || available < needed;
	}

	$effect(() => {
		void [phase, count, name, backText];
		if (!triggerEl || typeof ResizeObserver === 'undefined') return;
		const head = triggerEl.closest('.head') ?? triggerEl.parentElement;
		if (!head) return;
		measureFit();
		const ro = new ResizeObserver(measureFit);
		ro.observe(head);
		return () => ro.disconnect();
	});

	const ariaLabel = $derived.by(() => {
		if (phase === 'back') return backText || t('RÉTABLI');
		if (open) return t('Fermer la liste des alertes');
		return name
			? t(
					{ one: '{n} alerte critique : {name}', other: '{n} alertes critiques : {name}' },
					{ n: count, name }
				)
			: t({ one: '{n} alerte critique', other: '{n} alertes critiques' }, { n: count });
	});
</script>

{#if phase !== 'none'}
	<span class="chip-probe font-mono" aria-hidden="true" bind:this={probeEl}>
		{#if phase === 'back'}
			<span>✓</span><span>{backText || t('RÉTABLI')}</span>
		{:else}
			<span>×</span><span>{count}</span>{#if name}<span class="probe-name">{name}</span>{/if}
		{/if}
	</span>
	<button
		bind:this={triggerEl}
		type="button"
		class="mob-alert-chip font-mono"
		class:is-seen={phase === 'seen'}
		class:is-back={phase === 'back'}
		class:is-compact={compact}
		class:is-still={still}
		aria-expanded={phase === 'back' ? undefined : open}
		aria-controls="alert-card"
		aria-label={ariaLabel}
		onclick={() => {
			if (phase !== 'back') ontoggle();
		}}
	>
		<span class="chip-inner">
			{#if phase === 'back'}
				<span class="chip-x" aria-hidden="true">✓</span>
				{#if !compact}
					<span class="chip-name-wrap cw-clip" use:autoScroll={backText}>
						<span>{backText}</span>
					</span>
				{/if}
			{:else}
				<span class="chip-x" aria-hidden="true">×</span>
				<span class="chip-count">{count}</span>
				{#if !compact && name}
					<span class="chip-name-wrap cw-clip" use:autoScroll={name}>
						<span>{name}</span>
					</span>
				{/if}
			{/if}
		</span>
	</button>
{/if}

<style>
	.chip-probe {
		position: fixed;
		top: -9999px;
		left: -9999px;
		visibility: hidden;
		pointer-events: none;
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		max-width: 10.5rem;
		padding: 0 0.75rem;
		white-space: nowrap;
		font-size: 0.75rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}
	.probe-name {
		max-width: 5.8rem;
		overflow: hidden;
	}
	.mob-alert-chip {
		display: none;
	}
	@media (max-width: 1180px) {
		.mob-alert-chip {
			position: relative;
			flex: 0 1 auto;
			display: inline-flex;
			align-items: center;
			justify-content: center;
			min-width: 44px;
			min-height: 44px;
			max-width: 10.5rem;
			padding: 0 0.75rem;
			border: 0;
			border-block: 6px solid transparent;
			background: var(--color-red);
			background-clip: padding-box;
			color: #000;
			font-size: 0.75rem;
			font-weight: 700;
			letter-spacing: 0.08em;
			text-transform: uppercase;
			white-space: nowrap;
			clip-path: polygon(7px 6px, 100% 6px, calc(100% - 7px) calc(100% - 6px), 0 calc(100% - 6px));
			filter: drop-shadow(0 0 8px rgb(255 26 26 / 0.55));
			cursor: pointer;
			transition:
				background 0.15s,
				color 0.15s;
		}
		.mob-alert-chip:not(.is-still) {
			animation: mob-chip-in 0.34s cubic-bezier(0.16, 1, 0.3, 1) both;
		}
		.mob-alert-chip.is-compact {
			min-width: 48px;
			padding: 0 0.65rem;
		}
		.mob-alert-chip.is-seen {
			background: #140404;
			background-clip: padding-box;
			color: #ff4242;
			filter: none;
			box-shadow: inset 0 0 0 1.5px rgb(255 66 66 / 0.85);
		}
		.mob-alert-chip.is-back {
			background: var(--color-green);
			background-clip: padding-box;
			color: #000;
			filter: drop-shadow(0 0 8px rgb(122 212 106 / 0.5));
		}
		.mob-alert-chip:focus-visible {
			outline: 2px solid #fff;
			outline-offset: -2px;
		}
		.chip-inner {
			display: inline-flex;
			align-items: center;
			gap: 0.3rem;
			min-width: 0;
			overflow: hidden;
		}
		.chip-x,
		.chip-count {
			flex: none;
		}
		.chip-name-wrap {
			min-width: 0;
			max-width: 5.8rem;
		}
	}
	@keyframes mob-chip-in {
		0% {
			opacity: 0;
			transform: translateY(-4px);
		}
		100% {
			opacity: 1;
			transform: none;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.mob-alert-chip {
			animation: none !important;
		}
	}
</style>
