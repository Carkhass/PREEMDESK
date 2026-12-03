<script>
	import { LOGOS } from '#lib/widgets/services/logos.js';

	/**
	 * Un logo de service, aux deux tons du thème. Décoratif : le nom est écrit à côté. Autour de lui,
	 * `--logo` impose une seule couleur (celle d'un état), `--logo-size` sa taille.
	 * @type {{ id: string }}
	 */
	let { id } = $props();
</script>

<svg class="logo" viewBox="0 0 24 24" aria-hidden="true">
	{#each LOGOS[id] as shape, i (i)}<path class={shape[0]} d={shape.slice(2)} />{/each}
</svg>

<style>
	.logo {
		--one: var(--logo, var(--acc));
		--two: var(--logo, var(--sec));
		flex: none;
		width: var(--logo-size, max(1.125rem, 18px));
		height: var(--logo-size, max(1.125rem, 18px));
		fill: none;
		stroke-width: 1.8;
	}
	.a {
		fill: var(--one);
		fill-opacity: 0.24;
		stroke: var(--one);
	}
	.b {
		fill: var(--two);
		fill-opacity: 0.24;
		stroke: var(--two);
	}
	.s {
		fill: var(--one);
	}
	.t {
		fill: var(--two);
	}
	.l {
		stroke: var(--one);
		stroke-width: 2;
	}
	.m {
		stroke: var(--two);
		stroke-width: 2;
	}
	.f {
		fill: var(--two);
		fill-opacity: 0.4;
	}
	.g {
		stroke: var(--two);
		stroke-opacity: 0.4;
		stroke-width: 2;
	}
</style>
