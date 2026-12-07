<script>
	import { glitchCard } from '#lib/fx/glitch.js';
	import { t } from '#lib/i18n/t.js';
	import { chooseAppearance } from '#lib/theme/apply.js';

	/**
	 * `onarrange` n'est donné que si l'on peut écrire le YAML : sans lui, pas de crayon.
	 * @type {{
	 *   appearance: import('#lib/theme/appearance.js').Appearance,
	 *   arranging?: boolean,
	 *   saving?: boolean,
	 *   onarrange?: () => void,
	 *   onvalidate?: () => void,
	 *   oncancel?: () => void,
	 *   onrecheck?: () => Promise<void>
	 * }}
	 * `onrecheck` : le bouton ↻, qui revérifie les services tout de suite.
	 */
	let {
		appearance,
		arranging = false,
		saving = false,
		onarrange,
		onvalidate,
		oncancel,
		onrecheck
	} = $props();

	let checking = $state(false);
	/** @param {MouseEvent} event */
	async function recheck(event) {
		if (!onrecheck || checking) return;
		const button = /** @type {Element} */ (event.currentTarget);
		checking = true;
		await onrecheck();
		checking = false;
		glitchCard(button);
	}

	/** @type {Record<string, { label: string, next: string }>} */
	const SORTS = {
		status: { label: t('ALERTES'), next: 'config' },
		config: { label: 'CONFIG', next: 'name' },
		name: { label: 'A → Z', next: 'custom' },
		custom: { label: t('PERSO'), next: 'status' }
	};
	const sort = $derived(SORTS[appearance.serviceSort]);

	/**
	 * @param {MouseEvent} event
	 * @param {string} key
	 * @param {string | boolean} value
	 */
	async function act(event, key, value) {
		const button = /** @type {Element} */ (event.currentTarget);
		await chooseAppearance(key, value);
		glitchCard(button);
	}

	/** @type {HTMLElement | undefined} */
	let pencil = $state();
	/** @type {HTMLElement | undefined} */
	let validate = $state();

	// Le bouton qu'on vient de presser disparaît : le focus passe à celui qui prend sa place.
	let wasArranging = false;
	$effect(() => {
		if (arranging !== wasArranging) (arranging ? validate : pencil)?.focus();
		wasArranging = arranging;
	});
</script>

<div class="flex flex-wrap gap-1">
	<button
		type="button"
		class="cw-card-action"
		data-active={appearance.servicesXl || undefined}
		disabled={arranging}
		onclick={(e) => act(e, 'servicesXl', !appearance.servicesXl)}
		>{appearance.servicesXl ? t('RÉDUIRE') : t('AGRANDIR')}</button
	>
	<button
		type="button"
		class="cw-card-action [word-spacing:-.45em]"
		data-active
		disabled={arranging}
		aria-label={t('Ordre des services : {order}. Changer d’ordre.', { order: sort.label })}
		onclick={(e) => act(e, 'serviceSort', sort.next)}>{t('ORDRE')} : {sort.label}</button
	>
	{#if onrecheck}
		<button
			type="button"
			class="cw-card-action recheck"
			class:spin={checking}
			disabled={arranging || checking}
			title={t('Revérifier les services maintenant')}
			aria-label={t('Revérifier les services maintenant')}
			aria-busy={checking}
			onclick={recheck}
		>
			<svg viewBox="0 0 24 24" aria-hidden="true">
				<path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5" />
			</svg>
		</button>
	{/if}
	{#if arranging}
		<!-- VALIDER tombe sous le pointeur, à la place du crayon. -->
		<button
			bind:this={validate}
			type="button"
			class="cw-card-action"
			data-active
			disabled={saving}
			onclick={onvalidate}>{saving ? t('ÉCRITURE…') : t('VALIDER')}</button
		>
		<button type="button" class="cw-card-action" disabled={saving} onclick={oncancel}
			>{t('ANNULER')}</button
		>
	{:else if onarrange && appearance.serviceSort === 'custom'}
		<button
			bind:this={pencil}
			type="button"
			class="cw-card-action pencil"
			title={t('Ordonner les services')}
			aria-label={t('Ordonner les services à la main')}
			onclick={onarrange}
		>
			<svg viewBox="0 0 24 24" aria-hidden="true">
				<path d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3" />
			</svg>
		</button>
	{/if}
</div>

<style>
	.recheck {
		display: grid;
		place-items: center;
		min-width: var(--hit);
		padding: 0;
	}
	.recheck svg {
		width: var(--icon);
		height: var(--icon);
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	/* Tourne le temps de la vérification ; sans mouvement, le bouton grisé suffit à le dire. */
	.spin svg {
		animation: recheck-spin 0.8s linear infinite;
	}
	@keyframes recheck-spin {
		to {
			transform: rotate(360deg);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.spin svg {
			animation: none;
		}
	}
	:global(.still) .spin svg {
		animation: none;
	}
	.pencil {
		display: grid;
		place-items: center;
		min-width: var(--hit);
		padding: 0;
	}
	.pencil svg {
		width: var(--icon);
		height: var(--icon);
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linejoin: round;
	}
</style>
