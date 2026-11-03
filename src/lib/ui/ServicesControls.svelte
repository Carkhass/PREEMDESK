<script>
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
</script>

<div class="flex flex-wrap">
	<button
		type="button"
		class="cw-card-action"
		onclick={() => applyAppearance(appearance, 'servicesXl', !appearance.servicesXl)}
		>{appearance.servicesXl ? 'RÉDUIRE' : 'AGRANDIR'}</button
	>
	<button
		type="button"
		class="cw-card-action"
		aria-label="Ordre des services : {sort.label}. Changer d'ordre."
		onclick={() => applyAppearance(appearance, 'serviceSort', sort.next)}
		>ORDRE · {sort.label}</button
	>
</div>
