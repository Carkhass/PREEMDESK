<script>
	import { tick } from 'svelte';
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
	 *   options?: { size?: 'sm' | 'md' | 'lg', groupBy?: boolean, compactPods?: boolean, usage?: boolean, usageBar?: boolean, sort?: 'status' | 'config' | 'name' | 'custom' },
	 *   onchange?: (patch: { size?: 'sm' | 'md' | 'lg', groupBy?: boolean, compactPods?: boolean, usage?: boolean, usageBar?: boolean, sort?: 'status' | 'config' | 'name' | 'custom' }) => Promise<unknown>,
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

	/** @type {('sm' | 'lg')[]} */
	const SIZE_KEYS = ['sm', 'lg'];
	/** @type {Record<'sm' | 'lg', string>} */
	const SIZE_LABELS = { sm: 'S', lg: 'L' };
	const rawSize = $derived(
		options?.size ??
			(appearance.serviceSize === 'sm' && appearance.servicesXl ? 'lg' : appearance.serviceSize)
	);
	const currentSize = $derived(rawSize === 'sm' ? 'sm' : 'lg');
	const currentGroupBy = $derived(options?.groupBy ?? appearance.serviceGroupBy);
	const currentCompactPods = $derived(options?.compactPods ?? appearance.serviceCompactPods);
	const currentUsage = $derived(options?.usage ?? appearance.serviceUsage);
	const currentUsageBar = $derived(options?.usageBar ?? appearance.serviceUsageBar);

	/**
	 * Change la taille des tuiles de cette carte (ou de l'aperçu URL en lecture seule).
	 * @param {Event} event
	 * @param {'sm' | 'lg'} next
	 */
	async function setSize(event, next) {
		const button = /** @type {Element} */ (event.currentTarget);
		const writing = onchange
			? onchange({ size: next })
			: (async () => {
					if (appearance.servicesXl && next !== 'lg') await chooseAppearance('servicesXl', false);
					await chooseAppearance('serviceSize', next);
				})();
		// Attend le montage des nouveaux socles (S ↔ L) pour que leur glitch rouge/cyan s'applique aux nœuds vivants.
		await tick();
		glitchCard(button);
		await writing;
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
	 * @param {'serviceSort' | 'serviceGroupBy' | 'serviceCompactPods' | 'serviceUsage' | 'serviceUsageBar'} appearanceKey
	 * @param {{ size?: 'sm' | 'md' | 'lg', groupBy?: boolean, compactPods?: boolean, usage?: boolean, usageBar?: boolean, sort?: 'status' | 'config' | 'name' | 'custom' }} patch
	 * @param {string | boolean} value
	 */
	async function act(event, appearanceKey, patch, value) {
		const button = /** @type {Element} */ (event.currentTarget);
		const writing = onchange ? onchange(patch) : chooseAppearance(appearanceKey, value);
		await tick();
		glitchCard(button);
		await writing;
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
		data-active
		disabled={arranging}
		aria-label={t('Ordre des services : {order}. Changer d’ordre.', { order: sort.label })}
		onclick={(e) => act(e, 'serviceSort', { sort: sort.next }, sort.next)}
		>{t('ORDRE : {order}', { order: sort.label })}</button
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
	<CardGear title={t('Services')} align="end">
		<div class="setting wide">
			<span class="what">
				<span class="name">{t('Taille des tuiles')}</span>
				<span class="hint">{t('S : ligne · L : tuile.')}</span>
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
						<span class="font-mono">{SIZE_LABELS[key]}</span>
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
		<label class="setting wide">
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
		<label class="setting wide">
			<span class="what">
				<span class="name">{t('Afficher conso')}</span>
				<span class="hint">{t('CPU et RAM des conteneurs sur les tuiles et puces.')}</span>
			</span>
			<input
				type="checkbox"
				class="sr-only"
				checked={currentUsage}
				onchange={(e) =>
					act(e, 'serviceUsage', { usage: e.currentTarget.checked }, e.currentTarget.checked)}
			/>
			<span class="switch" aria-hidden="true"></span>
		</label>
		<label class="setting wide last">
			<span class="what">
				<span class="name">{t('Jauge de conso')}</span>
				<span class="hint">{t('Barre de charge 2 px sur chaque tuile.')}</span>
			</span>
			<input
				type="checkbox"
				class="sr-only"
				checked={currentUsageBar}
				onchange={(e) =>
					act(e, 'serviceUsageBar', { usageBar: e.currentTarget.checked }, e.currentTarget.checked)}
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
