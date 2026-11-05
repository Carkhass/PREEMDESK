<script>
	import { glitchCard } from '#lib/fx/glitch.js';
	import { applyAppearance } from '#lib/theme/apply.js';

	/**
	 * `onarrange` n'est donné que si l'on peut écrire le YAML : sans lui, pas de crayon.
	 * @type {{
	 *   appearance: import('#lib/theme/appearance.js').Appearance,
	 *   arranging?: boolean,
	 *   saving?: boolean,
	 *   onarrange?: () => void,
	 *   onvalidate?: () => void,
	 *   oncancel?: () => void
	 * }}
	 */
	let { appearance, arranging = false, saving = false, onarrange, onvalidate, oncancel } = $props();

	/** @type {Record<string, { label: string, next: string }>} */
	const SORTS = {
		status: { label: 'ALERTES', next: 'config' },
		config: { label: 'CONFIG', next: 'name' },
		name: { label: 'A → Z', next: 'custom' },
		custom: { label: 'CUSTOM', next: 'status' }
	};
	const sort = $derived(SORTS[appearance.serviceSort]);

	/**
	 * @param {MouseEvent} event
	 * @param {string} key
	 * @param {string | boolean} value
	 */
	async function act(event, key, value) {
		const button = /** @type {Element} */ (event.currentTarget);
		await applyAppearance(appearance, key, value);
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
		>{appearance.servicesXl ? 'RÉDUIRE' : 'AGRANDIR'}</button
	>
	<button
		type="button"
		class="cw-card-action [word-spacing:-.45em]"
		data-active
		disabled={arranging}
		aria-label="Ordre des services : {sort.label}. Changer d'ordre."
		onclick={(e) => act(e, 'serviceSort', sort.next)}>ORDRE : {sort.label}</button
	>
	{#if arranging}
		<!-- VALIDER tombe sous le pointeur, à la place du crayon. -->
		<button
			bind:this={validate}
			type="button"
			class="cw-card-action"
			data-active
			disabled={saving}
			onclick={onvalidate}>{saving ? 'ÉCRITURE…' : 'VALIDER'}</button
		>
		<button type="button" class="cw-card-action" disabled={saving} onclick={oncancel}
			>ANNULER</button
		>
	{:else if onarrange && appearance.serviceSort === 'custom'}
		<button
			bind:this={pencil}
			type="button"
			class="cw-card-action pencil"
			title="Ordonner les services"
			aria-label="Ordonner les services à la main"
			onclick={onarrange}
		>
			<svg viewBox="0 0 24 24" aria-hidden="true">
				<path d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3" />
			</svg>
		</button>
	{/if}
</div>

<style>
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
