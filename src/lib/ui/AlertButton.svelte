<script>
	import { t } from '#lib/i18n/t.js';

	/**
	 * Le bouton d'alerte « Touche » de l'en-tête, le même partout. Sur ordinateur, `Header` le pose dans un
	 * vide réservé et choisit sa forme (`data-form` : full → count → icon) selon la place ; à 1180 px et
	 * moins, il est toujours réduit à « ! 1 ».
	 * @type {{
	 *   phase: 'none' | 'live' | 'seen' | 'back',
	 *   open: boolean,
	 *   count: number,
	 *   name: string,
	 *   backText: string,
	 *   elapsed?: string,
	 *   desk?: number | null,
	 *   leaving?: boolean,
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
		elapsed = '',
		desk = null,
		leaving = false,
		still = false,
		ontoggle,
		triggerEl = $bindable()
	} = $props();

	const ariaLabel = $derived.by(() => {
		if (phase === 'back') return backText || t('RÉTABLI');
		if (open) return t('Fermer la liste des alertes');
		const label = t(
			{ one: '{n} alerte critique : {name}', other: '{n} alertes critiques : {name}' },
			{ n: count, name }
		);
		return [label, elapsed, phase === 'seen' ? t('VU') : ''].filter(Boolean).join(' · ');
	});
</script>

{#if phase !== 'none'}
	<button
		bind:this={triggerEl}
		type="button"
		class="al font-mono"
		class:is-seen={phase === 'seen'}
		class:is-back={phase === 'back'}
		class:is-open={open}
		class:is-still={still}
		class:leaving
		aria-expanded={phase === 'back' ? undefined : open}
		aria-controls="alert-card"
		aria-label={ariaLabel}
		onclick={() => {
			if (phase !== 'back') ontoggle();
		}}
	>
		<span class="al-face">
			<!-- Les deux libellés occupent la même case : ouvrir la liste ne change pas la largeur. -->
			<span class="al-stack">
				<span class="al-main" class:off={open}>
					<span class="al-bang" aria-hidden="true">{phase === 'back' ? '✓' : '!'}</span>
					{#if phase === 'back'}
						<span class="al-full">{backText}</span>
						<span class="al-count-only">{t('RÉTABLI')}</span>
					{:else}
						<span>{count}</span>
						<span class="al-full">{count === 1 ? name : t('PANNES')}</span>
						{#if desk !== null}<span class="al-tag al-full">→{desk}</span>{/if}
						{#if phase === 'seen'}<span class="al-tag al-seen">{t('VU')}</span>{/if}
					{/if}
				</span>
				<span class="al-main" class:off={!open}>
					<span aria-hidden="true">✕</span><span class="al-shut">{t('FERMER')}</span>
				</span>
			</span>
			{#if phase !== 'back'}
				<span class="al-chev" aria-hidden="true">{open ? '▴' : '▾'}</span>
			{/if}
		</span>
	</button>
{/if}

<style>
	.al {
		display: inline-flex;
		margin: 0;
		padding: 0;
		border: 0;
		background: none;
		color: #000;
		font-size: 0.76rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		white-space: nowrap;
		cursor: pointer;
		filter: drop-shadow(0 3px 0 #7a0000) drop-shadow(0 0 9px rgb(255 26 26 / 0.45));
		transition:
			translate 0.12s,
			opacity 0.4s;
	}
	.al:hover {
		translate: 0 -1px;
		filter: brightness(1.18) drop-shadow(0 4px 0 #7a0000) drop-shadow(0 0 14px rgb(255 26 26 / 0.8));
	}
	.al:active {
		translate: 0 2px;
		filter: drop-shadow(0 1px 0 #7a0000);
	}
	/* L'angle coupé mange un contour ordinaire : le focus est dessiné par des ombres. */
	.al:focus-visible {
		outline: none;
		filter: drop-shadow(2px 0 0 #fff) drop-shadow(-2px 0 0 #fff) drop-shadow(0 2px 0 #fff)
			drop-shadow(0 -2px 0 #fff);
	}
	.al.leaving {
		opacity: 0;
		pointer-events: none;
	}
	.al-face {
		display: inline-flex;
		align-items: stretch;
		min-height: max(2.2rem, 32px);
		background: #ff1a1a;
		clip-path: polygon(0 0, calc(100% - 9px) 0, 100% 9px, 100% 100%, 9px 100%, 0 calc(100% - 9px));
	}
	.al-stack {
		display: inline-grid;
	}
	.al-main {
		grid-area: 1 / 1;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.45rem;
		padding: 0 0.7rem;
	}
	.al-main.off {
		visibility: hidden;
	}
	.al-bang {
		display: grid;
		place-items: center;
		width: 1.2rem;
		height: 1.2rem;
		background: #000;
		color: #ff4242;
		font-size: 0.72rem;
		clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%);
	}
	.al-tag {
		padding: 0.05rem 0.3rem;
		border: 1px solid currentColor;
		font-size: 0.68rem;
	}
	.al-chev {
		display: grid;
		place-items: center;
		width: 1.9rem;
		margin: 3px 3px 3px 0;
		background: #000;
		color: #ff4242;
		font-size: 0.9rem;
	}
	.al-count-only {
		display: none;
	}
	.al:global([data-form='count']) .al-full,
	.al:global([data-form='icon']) :is(.al-full, .al-seen, .al-shut, .al-chev, .al-count-only) {
		display: none;
	}
	.al:global([data-form='count']) .al-count-only {
		display: inline;
	}
	.al:global([data-form='icon']) .al-main {
		min-width: 2.75rem;
		gap: 0.3rem;
		padding: 0 0.45rem;
	}
	.al.is-seen {
		filter: drop-shadow(0 3px 0 #3a0000);
	}
	.al.is-seen .al-face {
		padding: 1.5px;
		background: #ff4242;
	}
	.al.is-seen .al-main {
		background: #140404;
		color: #ff6a6a;
	}
	.al.is-seen .al-bang {
		background: #ff4242;
		color: #000;
	}
	.al.is-seen .al-chev {
		margin: 0 0 0 1.5px;
	}
	.al.is-back {
		cursor: default;
		filter: drop-shadow(0 0 9px rgb(122 212 106 / 0.5));
	}
	.al.is-back .al-face {
		background: #7ad46a;
	}
	.al.is-back .al-bang {
		color: #7ad46a;
	}
	.al:not(.is-still, .is-seen, .is-back, .is-open) .al-bang {
		animation: al-blink 1.4s steps(2) infinite;
	}
	.al.is-still {
		transition: none;
	}
	@keyframes al-blink {
		50% {
			opacity: 0.45;
		}
	}
	@media (pointer: coarse) {
		.al-face {
			min-height: max(44px, 2.75rem);
		}
	}
	@media (max-width: 1180px) {
		.al-face {
			min-height: 44px;
		}
		.al :is(.al-full, .al-seen, .al-shut, .al-chev, .al-count-only) {
			display: none;
		}
		.al .al-main {
			min-width: 44px;
			gap: 0.3rem;
			padding: 0 0.3rem;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.al {
			transition: none;
		}
		.al .al-bang {
			animation: none !important;
		}
	}
</style>
