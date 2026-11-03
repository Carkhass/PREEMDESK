<script>
	import { glitchCard } from '#lib/fx/glitch.js';
	import { applyAppearance } from '#lib/theme/apply.js';

	/** @type {{ appearance: import('#lib/theme/appearance.js').Appearance }} */
	let { appearance } = $props();

	/** @type {Record<string, { label: string, next: string }>} */
	const SORTS = {
		status: { label: 'ALERTES', next: 'config' },
		config: { label: 'CONFIG', next: 'name' },
		name: { label: 'A → Z', next: 'status' }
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
</script>

<div class="flex flex-wrap gap-1">
	<button
		type="button"
		class="cw-card-action"
		data-active={appearance.servicesXl || undefined}
		onclick={(e) => act(e, 'servicesXl', !appearance.servicesXl)}
		>{appearance.servicesXl ? 'RÉDUIRE' : 'AGRANDIR'}</button
	>
	<button
		type="button"
		class="cw-card-action [word-spacing:-.45em]"
		data-active
		aria-label="Ordre des services : {sort.label}. Changer d'ordre."
		onclick={(e) => act(e, 'serviceSort', sort.next)}>ORDRE : {sort.label}</button
	>
</div>
