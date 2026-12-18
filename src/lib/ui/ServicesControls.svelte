<script>
	import { glitchCard } from '#lib/fx/glitch.js';
	import { t } from '#lib/i18n/t.js';
	import { chooseAppearance } from '#lib/theme/apply.js';
	import CardGear from '#lib/ui/CardGear.svelte';

	/**
	 * `onarrange` n'est donné que si l'on peut écrire le YAML : sans lui, pas de crayon.
	 * `onchange` écrit les options d'affichage sur cette carte seule ; absent (extérieur / lecture seule),
	 * les changements passent par `chooseAppearance` (aperçu temporaire dans l'URL).
	 * @type {{
	 *   appearance: import('#lib/theme/appearance.js').Appearance,
	 *   options?: { size?: 'sm' | 'md' | 'lg', groupBy?: boolean, compactPods?: boolean, sort?: 'status' | 'config' | 'name' | 'custom' },
	 *   onchange?: (patch: { size?: 'sm' | 'md' | 'lg', groupBy?: boolean, compactPods?: boolean, sort?: 'status' | 'config' | 'name' | 'custom' }) => Promise<unknown>,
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
		options,
		onchange,
		arranging = false,
		saving = false,
		onarrange,
		onvalidate,
		oncancel,
		onrecheck
	} = $props();
	const uid = $props.id();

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

	/** @type {('sm' | 'md' | 'lg')[]} */
	const SIZE_KEYS = ['sm', 'md', 'lg'];
	/** @type {Record<'sm' | 'md' | 'lg', { label: string, next: 'sm' | 'md' | 'lg' }>} */
	const SIZES = {
		sm: { label: 'S', next: 'md' },
		md: { label: 'M', next: 'lg' },
		lg: { label: 'L', next: 'sm' }
	};
	const currentSize = $derived(
		options?.size ??
			(appearance.serviceSize === 'sm' && appearance.servicesXl ? 'lg' : appearance.serviceSize)
	);
	const sizeInfo = $derived(SIZES[currentSize] ?? SIZES.sm);
	const currentGroupBy = $derived(options?.groupBy ?? appearance.serviceGroupBy);
	const currentCompactPods = $derived(options?.compactPods ?? appearance.serviceCompactPods);

	/**
	 * Change la taille des tuiles de cette carte (ou de l'aperçu URL en lecture seule).
	 * @param {Event} event
	 * @param {'sm' | 'md' | 'lg'} next
	 */
	async function setSize(event, next) {
		const button = /** @type {Element} */ (event.currentTarget);
		if (onchange) await onchange({ size: next });
		else {
			if (appearance.servicesXl && next !== 'lg') await chooseAppearance('servicesXl', false);
			await chooseAppearance('serviceSize', next);
		}
		glitchCard(button);
	}

	/** @type {Record<string, { label: string, next: 'status' | 'config' | 'name' | 'custom' }>} */
	const SORTS = {
		status: { label: t('ALERTES'), next: 'config' },
		config: { label: 'CONFIG', next: 'name' },
		name: { label: 'A → Z', next: 'custom' },
		custom: { label: t('PERSO'), next: 'status' }
	};
	const currentSort = $derived(options?.sort ?? appearance.serviceSort);
	const sort = $derived(SORTS[currentSort] ?? SORTS.status);

	/**
	 * @param {Event} event
	 * @param {'serviceSort' | 'serviceGroupBy' | 'serviceCompactPods'} appearanceKey
	 * @param {{ size?: 'sm' | 'md' | 'lg', groupBy?: boolean, compactPods?: boolean, sort?: 'status' | 'config' | 'name' | 'custom' }} patch
	 * @param {string | boolean} value
	 */
	async function act(event, appearanceKey, patch, value) {
		const button = /** @type {Element} */ (event.currentTarget);
		if (onchange) await onchange(patch);
		else await chooseAppearance(appearanceKey, value);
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
		class="cw-card-action [word-spacing:-.45em]"
		data-active={currentSize !== 'sm' || undefined}
		disabled={arranging}
		aria-label={t('Taille des tuiles : {size}. Changer de taille.', { size: sizeInfo.label })}
		onclick={(e) => setSize(e, sizeInfo.next)}>{t('TAILLE')} : {sizeInfo.label}</button
	>
	<button
		type="button"
		class="cw-card-action [word-spacing:-.45em]"
		data-active
		disabled={arranging}
		aria-label={t('Ordre des services : {order}. Changer d’ordre.', { order: sort.label })}
		onclick={(e) => act(e, 'serviceSort', { sort: sort.next }, sort.next)}
		>{t('ORDRE')} : {sort.label}</button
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
	{:else if onarrange && currentSort === 'custom'}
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
	<CardGear title={t('Services')}>
		<div class="setting wide">
			<span class="what">
				<span class="name">{t('Taille des tuiles')}</span>
				<span class="hint">{t('S : ligne · M : tuile fixe · L : remplit la carte.')}</span>
			</span>
			<div class="segments" role="radiogroup" aria-label={t('Taille des tuiles')}>
				{#each SIZE_KEYS as key (key)}
					<label class="segment">
						<input
							type="radio"
							name="service-size-{uid}"
							class="sr-only"
							checked={currentSize === key}
							onchange={(e) => setSize(e, key)}
						/>
						<span class="font-mono">{SIZES[key].label}</span>
					</label>
				{/each}
			</div>
		</div>
		<label class="setting wide">
			<span class="what">
				<span class="name">{t('Grouper par gestionnaire')}</span>
				<span class="hint">{t('Sépare Proxmox, Portainer et les autres en socles.')}</span>
			</span>
			<input
				type="checkbox"
				class="sr-only"
				checked={currentGroupBy}
				onchange={(e) =>
					act(e, 'serviceGroupBy', { groupBy: e.currentTarget.checked }, e.currentTarget.checked)}
			/>
			<span class="switch" aria-hidden="true"></span>
		</label>
		<label class="setting wide last">
			<span class="what">
				<span class="name">{t('Conteneurs compacts')}</span>
				<span class="hint">{t('Affiche les conteneurs sans lien en puces dans chaque socle.')}</span
				>
			</span>
			<input
				type="checkbox"
				class="sr-only"
				checked={currentCompactPods}
				onchange={(e) =>
					act(
						e,
						'serviceCompactPods',
						{ compactPods: e.currentTarget.checked },
						e.currentTarget.checked
					)}
			/>
			<span class="switch" aria-hidden="true"></span>
		</label>
	</CardGear>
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
