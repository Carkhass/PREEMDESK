<script>
	import { LOGOS } from '#lib/widgets/services/logos.js';

	/**
	 * Un logo de service, aux deux tons du thème. Décoratif : le nom est écrit à côté. Autour de lui,
	 * `--logo` impose une seule couleur (celle d'un état), `--logo-size` sa taille.
	 * @type {{ id: string }}
	 */
	let { id } = $props();
</script>

<svg class="logo cw-logo" viewBox="0 0 24 24" aria-hidden="true">
	{#each LOGOS[id] as shape, i (i)}<path class={shape[0]} d={shape.slice(2)} />{/each}
</svg>

<style>
	.logo {
		flex: none;
		width: var(--logo-size, max(1.125rem, 18px));
		height: var(--logo-size, max(1.125rem, 18px));
	}
</style>
