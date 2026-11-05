<script>
	import { onMount } from 'svelte';
	import { drawRetroScene, sceneSize } from './retro-scene.js';

	/** Un petit écart de hauteur, comme la barre d'adresse d'un téléphone, ne vaut pas un nouveau dessin. */
	const REDRAW_HEIGHT_RATIO = 0.15;
	const RESIZE_PAUSE_MS = 200;

	/**
	 * @type {{ palette: import('./retro-scene.js').Palette, horizon: string }}
	 */
	let { palette, horizon } = $props();

	/** @type {HTMLCanvasElement | undefined} */
	let canvas = $state();
	let drawn = { width: 0, height: 0 };
	let mounted = $state(false);

	function draw() {
		if (!canvas) return;
		const width = innerWidth;
		const height = innerHeight;
		const { pixelWidth, pixelHeight, logicalWidth } = sceneSize(width, height, devicePixelRatio);
		canvas.width = pixelWidth;
		canvas.height = pixelHeight;
		drawRetroScene(canvas, { palette, horizon, logicalWidth });
		drawn = { width, height };
	}

	// Une fois la page affichée : le dessin ne retarde jamais l'apparition du tableau de bord.
	onMount(() => {
		const first = requestAnimationFrame(() => setTimeout(() => (mounted = true)));
		/** @type {ReturnType<typeof setTimeout> | undefined} */
		let pause;
		const onResize = () => {
			clearTimeout(pause);
			pause = setTimeout(() => {
				const taller = Math.abs(innerHeight - drawn.height) / Math.max(drawn.height, 1);
				if (innerWidth !== drawn.width || taller > REDRAW_HEIGHT_RATIO) draw();
			}, RESIZE_PAUSE_MS);
		};
		addEventListener('resize', onResize);
		return () => {
			cancelAnimationFrame(first);
			clearTimeout(pause);
			removeEventListener('resize', onResize);
		};
	});

	$effect(() => {
		void palette;
		void horizon;
		if (mounted) draw();
	});
</script>

<div class="scene" style="--sky1:{palette.sky1};--sky2:{palette.sky2}">
	<canvas bind:this={canvas}></canvas>
</div>

<style>
	/* Le ciel du thème, le temps du premier dessin. */
	.scene {
		position: absolute;
		inset: 0;
		background: linear-gradient(to bottom, #04010c, var(--sky1) 26%, var(--sky2) 50%, #05010d 60%);
	}
	canvas {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
</style>
