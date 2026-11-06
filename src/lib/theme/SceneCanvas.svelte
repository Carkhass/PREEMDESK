<script>
	import { onMount } from 'svelte';
	import { sceneSize } from './retro-scene.js';

	/** Un petit écart de hauteur, comme la barre d'adresse d'un téléphone, ne vaut pas un nouveau dessin. */
	const REDRAW_HEIGHT_RATIO = 0.15;
	const RESIZE_PAUSE_MS = 200;

	/**
	 * Un fond dessiné une seule fois sur un canvas, puis redessiné seulement si la fenêtre ou ses
	 * réglages changent. `paint` reçoit le canvas, déjà à la bonne taille, et la largeur de la scène.
	 * @type {{ paint: (canvas: HTMLCanvasElement, logicalWidth: number) => void | Promise<void>, base: string }}
	 */
	let { paint, base } = $props();

	/** @type {HTMLCanvasElement | undefined} */
	let canvas = $state();
	let drawn = { width: 0, height: 0 };
	let mounted = $state(false);
	let ticket = 0;

	async function draw() {
		if (!canvas) return;
		const width = innerWidth;
		const height = innerHeight;
		const { pixelWidth, pixelHeight, logicalWidth } = sceneSize(width, height, devicePixelRatio);
		const mine = ++ticket;
		// Le dessin se fait à part : l'ancien fond reste affiché jusqu'au nouveau.
		const next = document.createElement('canvas');
		next.width = pixelWidth;
		next.height = pixelHeight;
		await paint(next, logicalWidth);
		if (mine !== ticket || !canvas) return;
		canvas.width = pixelWidth;
		canvas.height = pixelHeight;
		canvas.getContext('2d')?.drawImage(next, 0, 0);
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
		void paint;
		if (mounted) draw();
	});
</script>

<div class="scene" style="background:{base}">
	<canvas bind:this={canvas}></canvas>
</div>

<style>
	/* Le fond retenu par le thème, le temps du premier dessin. */
	.scene {
		position: absolute;
		inset: 0;
	}
	canvas {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
</style>
