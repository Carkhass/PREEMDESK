<script>
	import { getContext } from 'svelte';
	import { t } from '#lib/i18n/t.js';
	import { placeMenu } from '#lib/ui/place-menu.js';
	import { rhythmLabel } from '#lib/widgets/refresh.js';
	import { CARD_SOURCE } from './panel-context.js';
	/**
	 * La roue crantée d'une carte, à droite de son titre : ce qu'elle montre (une case par bloc, `fields`),
	 * et ses réglages propres en plus (`children`, les vues de l'Hyperviseur). Chaque choix s'écrit tout de
	 * suite dans le YAML, pour cette carte seule. Le même panneau que les réglages de l'en-tête.
	 * @type {{
	 *   title: string,
	 *   fields?: [string, string][],
	 *   hidden?: Set<string>,
	 *   onhide?: (hide: string[]) => Promise<string>,
	 *   problem?: string,
	 *   note?: string,
	 *   align?: 'start' | 'end',
	 *   children?: import('svelte').Snippet
	 * }}
	 */
	let {
		title,
		fields = [],
		hidden = new Set(),
		onhide,
		problem = '',
		note = '',
		align = 'start',
		children
	} = $props();

	/** Le rythme de la carte, posé par la page : choisi ici, pour cette carte seule. */
	const card =
		/** @type {{ rhythm?: import('./panel-context.js').CardRhythm | null, talk?: (() => void) | null } | undefined} */ (
			getContext(CARD_SOURCE)
		);
	const rhythm = $derived(card?.rhythm ?? null);
	const talk = $derived(card?.talk ?? null);

	const menuId = $props.id();
	let busy = $state(false);
	let failure = $state('');
	/** File d'attente « dernier choix gagnant » : une case cochée pendant un enregistrement n'est jamais perdue. */
	let pendingHidden = $state(/** @type {Set<string> | null} */ (null));
	/** @type {string[] | null} */
	let queuedHide = null;
	const shownHidden = $derived(pendingHidden ?? hidden);
	/** @type {HTMLElement | undefined} */
	let gear = $state();
	/** @type {HTMLElement | undefined} */
	let menu = $state();

	/** Sous la roue, sans sortir de l'écran : le menu vit hors du découpage de la carte. */
	function place() {
		if (gear && menu) placeMenu(gear, menu, 6, align);
	}

	/**
	 * Ouvre la roue depuis un raccourci de la carte (ex. « N masqués »).
	 * @param {string} [focusSelector]
	 */
	export function open(focusSelector) {
		if (!menu) return;
		if (!menu.matches(':popover-open')) menu.showPopover();
		if (focusSelector) {
			queueMicrotask(() => {
				const target = /** @type {HTMLElement | null} */ (menu?.querySelector(focusSelector));
				target?.focus();
			});
		}
	}

	/** @param {string} value Vide : le rythme de son type. */
	async function pace(value) {
		if (!rhythm?.set || busy) return;
		busy = true;
		failure = (await rhythm.set(value ? Number(value) : null)) ?? '';
		busy = false;
	}

	/** @param {string} key @param {boolean} shown @param {HTMLInputElement} [input] */
	async function toggle(key, shown, input) {
		if (!onhide) return;
		const base = pendingHidden ?? hidden;
		const next = fields.map(([k]) => k).filter((k) => (k === key ? !shown : base.has(k)));
		pendingHidden = new Set(next);
		if (busy) {
			queuedHide = next;
			return;
		}
		busy = true;
		let toSend = next;
		while (toSend) {
			queuedHide = null;
			failure = (await onhide(toSend)) ?? '';
			if (queuedHide) {
				toSend = queuedHide;
			} else {
				break;
			}
		}
		busy = false;
		pendingHidden = null;
		// Garde le focus sur la case cochée pour qu'Échap ou Espace reste réactif au clavier.
		if (input && menu?.matches(':popover-open') && document.activeElement !== input) {
			input.focus();
		}
	}

	/** @param {ToggleEvent} event */
	function onMenuToggle(event) {
		place();
		if (event.newState === 'closed') {
			queueMicrotask(() => {
				if (
					!document.activeElement ||
					document.activeElement === document.body ||
					menu?.contains(document.activeElement)
				) {
					gear?.focus();
				}
			});
		}
	}

	/** @param {KeyboardEvent} event */
	function onMenuKeydown(event) {
		if (event.key !== 'Escape') return;
		event.preventDefault();
		menu?.hidePopover();
		gear?.focus();
	}
</script>

<button
	bind:this={gear}
	type="button"
	class="gear cw-card-action"
	popovertarget="{menuId}-gear"
	title={t('Options de la carte')}
	aria-label={t('Options de la carte')}
>
	<svg viewBox="0 0 24 24" aria-hidden="true">
		<circle cx="12" cy="12" r="3" />
		<path
			d="M12 2.5l1.6 2.6 3-.8.8 3 2.6 1.6-1.4 2.7 1.4 2.7-2.6 1.6-.8 3-3-.8L12 21.5l-1.6-2.6-3 .8-.8-3-2.6-1.6 1.4-2.7-1.4-2.7 2.6-1.6.8-3 3 .8z"
		/>
	</svg>
</button>
<div
	bind:this={menu}
	id="{menuId}-gear"
	popover
	role="dialog"
	tabindex="-1"
	class="cw-panel cw-menu cw-settings gear-panel"
	aria-label={t('Options de la carte')}
	onbeforetoggle={place}
	ontoggle={onMenuToggle}
	onkeydown={onMenuKeydown}
>
	<div class="panel-head flex items-center justify-between gap-3">
		<h2 class="cw-tag">{t('OPTIONS')}</h2>
		<button
			type="button"
			class="close cw-card-action"
			popovertarget="{menuId}-gear"
			popovertargetaction="hide">{t('FERMER')} <span aria-hidden="true">✕</span></button
		>
	</div>
	<div class="gear-body">
		<div class="group" role="group" aria-label={title}>
			<h3 class="group-title font-mono">{title}</h3>
			<div class="group-body">
				{@render children?.()}
				{#if rhythm}
					<label class="field wide row pace">
						<span>{t('Rythme')}</span>
						<select
							class="font-mono"
							value={rhythm.own ?? ''}
							disabled={!rhythm.set || busy}
							onchange={(e) => pace(e.currentTarget.value)}
						>
							<option value=""
								>{t('par défaut · {every}', { every: rhythmLabel(rhythm.fallback) })}</option
							>
							{#each rhythm.steps as step (step)}
								<option value={step}>{rhythmLabel(step)}</option>
							{/each}
						</select>
					</label>
				{/if}
				{#if fields.length}
					<fieldset class="field wide shown" aria-busy={busy}>
						<legend>{t('Afficher')}</legend>
						{#each fields as [key, label] (key)}
							<label class="toggle wide">
								<input
									type="checkbox"
									checked={!shownHidden.has(key)}
									onchange={(e) => toggle(key, e.currentTarget.checked, e.currentTarget)}
								/>
								<span>{label}</span>
							</label>
						{/each}
					</fieldset>
				{/if}
				{#if talk}
					<button
						type="button"
						class="cw-card-action talk"
						popovertarget="{menuId}-gear"
						popovertargetaction="hide"
						title={t('Ouvre l’assistant sur les données de cette carte')}
						onclick={talk}>{t('ENVOYER À L’IA')}</button
					>
				{/if}
			</div>
		</div>
		<p class="foot m-0 font-mono text-micro leading-snug text-label" role="status">
			{problem || failure || note || t('Enregistré immédiatement dans le YAML pour cette carte.')}
		</p>
	</div>
</div>

<style>
	/*
	 * Discrète, elle apparaît au survol de la carte, au clavier, et menu ouvert. Sans fondu : une opacité
	 * qui glisse, à côté de l'étiquette en biais, laissait Chrome repeindre celle-ci en rectangle à la
	 * sortie du survol.
	 */
	.gear {
		display: grid;
		place-items: center;
		min-width: var(--hit);
		padding: 0;
		visibility: hidden;
	}
	.gear svg {
		width: var(--icon);
		height: var(--icon);
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linejoin: round;
	}
	/* Au clavier : visible dès que le focus entre dans la carte (le titre d'abord), donc atteignable. */
	:global(.cw-panel:hover) .gear,
	:global(.cw-panel:focus-within) .gear,
	:global(.cw-panel:has(:popover-open)) .gear {
		visibility: visible;
	}
	/* Au doigt, pas de survol : la roue reste visible. */
	@media (hover: none) {
		.gear {
			visibility: visible;
		}
	}
	.gear-panel {
		position: fixed;
		inset: auto;
		width: min(26rem, calc(100vw - 1rem));
		margin: 0;
		border: 0;
	}
	.gear-body {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
		padding-top: 0.9rem;
	}
	.gear-body .group {
		margin-bottom: 0;
	}
	/* Le panneau est un menu, où une commande perd sa forme : ENVOYER À L'IA garde celle de la boîte noire. */
	.gear-panel .talk {
		align-self: flex-start;
		justify-content: center;
		min-height: var(--hit);
		padding: 0 1rem;
		clip-path: polygon(0.5rem 0, 100% 0, calc(100% - 0.5rem) 100%, 0 100%);
		background: rgb(255 255 255 / 0.07);
	}
	.gear-panel .talk:hover {
		background: rgb(255 255 255 / 0.16);
	}
	.shown {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		margin: 0;
		padding: 0;
		border: 0;
	}
	.gear-body :global(.pace select) {
		height: 2.35rem;
		padding: 0 0.4rem;
		border: 1px solid var(--color-line);
		background: #000;
		color: var(--color-bright);
		font-size: 0.8rem;
		line-height: 1.25;
	}
	.foot {
		padding-top: 0.6rem;
		border-top: 1px solid var(--color-line);
	}
</style>
