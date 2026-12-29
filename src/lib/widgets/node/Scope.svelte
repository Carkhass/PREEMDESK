<script>
	import { frameLoop, STILL_MS } from '#lib/fx/frame-loop.js';
	/**
	 * Le CPU en oscilloscope à rémanence : chaque cœur ajoute son onde à la trace, d'autant plus ample et
	 * rapide qu'il travaille. Un cœur saturé donne une onde nette ; toute la machine, un chaos qui tape
	 * les bords. Sans charge par cœur, une seule onde, celle du total. Sans animation, la trace est figée.
	 * @type {{ value: number | null | undefined, cores?: number[] | null }}
	 */
	let { value, cores = null } = $props();

	const FRAME_MS = 33;
	const FADE_S = 0.35;
	/** Le temps que met l'onde à rejoindre une nouvelle charge, plutôt que d'y sauter. */
	const EASE_S = 0.8;

	/** @type {HTMLCanvasElement | undefined} */
	let canvas = $state();

	/** Les charges de 0 à 1, une par cœur, ou le total seul. */
	const loads = $derived(
		(cores?.length ? cores : [value ?? 0]).map((v) => Math.min(1, Math.max(0, (v ?? 0) / 100)))
	);
	/** Lues par la boucle sans la redémarrer. */
	let current = { loads: [0], total: 0 };
	$effect(() => {
		current = { loads, total: Math.min(1, Math.max(0, (value ?? 0) / 100)) };
	});

	$effect(() => {
		if (!canvas) return;
		const context = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
		const style = getComputedStyle(canvas);
		// `style` suit la page : relue à chaque tracé, la couleur est celle du thème posé après coup, ou changé en direct.
		const accent = () => style.getPropertyValue('--acc').trim() || '#fcee0a';
		const warn = style.getPropertyValue('--color-warn').trim() || '#ff9f1c';
		const reduced = matchMedia('(prefers-reduced-motion: reduce)');
		const isStill = () => reduced.matches || !!canvas?.closest('.still, .light') || document.hidden;
		/** @type {number[]} */
		const phases = [];
		let width = 0;
		let height = 0;
		let last = performance.now();
		let drawn = '';
		/** Les charges affichées, qui glissent vers `current`. @type {number[]} */
		let shown = [];
		let shownTotal = 0;

		/** @param {number} seconds @param {boolean} still */
		function draw(seconds, still) {
			if (!width) return;
			const step = still ? 1 : 1 - Math.exp(-seconds / EASE_S);
			shown = current.loads.map(
				(load, k) => (shown[k] ?? load) + (load - (shown[k] ?? load)) * step
			);
			shownTotal += (current.total - shownTotal) * step;
			const loads = shown;
			const total = shownTotal;
			if (still) context.clearRect(0, 0, width, height);
			else {
				context.globalCompositeOperation = 'destination-out';
				context.fillStyle = `rgba(0,0,0,${1 - Math.exp(-seconds / FADE_S)})`;
				context.fillRect(0, 0, width, height);
				context.globalCompositeOperation = 'source-over';
			}
			const sum = loads.reduce((a, b) => a + b, 0);
			// Lente : l'onde d'un cœur seul reste nette, ce sont les écarts entre cœurs qui font le chaos.
			loads.forEach((load, k) => {
				phases[k] =
					(phases[k] ?? Math.random() * Math.PI * 2) + seconds * (0.5 + load * 2.5 + k * 0.2);
			});
			context.beginPath();
			for (let x = 0; x <= width; x += 2) {
				let y = 0;
				loads.forEach((load, k) => {
					y +=
						load *
						Math.sin((2 + k * 1.3) * (0.7 + total * 0.9) * (x / width) * Math.PI * 2 + phases[k]);
				});
				y = y / (1 + sum * 0.35) + (still ? 0 : (Math.random() - 0.5) * (0.02 + total * 0.08));
				const py = height / 2 - Math.min(1, Math.max(-1, y)) * height * 0.46;
				if (x) context.lineTo(x, py);
				else context.moveTo(x, py);
			}
			context.strokeStyle = total >= 0.9 ? warn : accent();
			context.globalAlpha = 0.25;
			context.lineWidth = 5;
			context.stroke();
			context.globalAlpha = 1;
			context.lineWidth = 1.5;
			context.stroke();
		}

		function resize() {
			if (!canvas) return;
			const ratio = Math.min(devicePixelRatio || 1, 2);
			const box = canvas.getBoundingClientRect();
			if (!box.width) return;
			width = box.width;
			height = box.height;
			canvas.width = Math.round(width * ratio);
			canvas.height = Math.round(height * ratio);
			context.setTransform(ratio, 0, 0, ratio, 0, 0);
			context.lineJoin = 'round';
			drawn = '';
		}

		/** @param {number} now */
		function frame(now) {
			if (isStill()) {
				// Figée : redessinée seulement quand la charge ou le thème change.
				const key = `${width}:${accent()}:${current.loads.join(',')}`;
				if (key !== drawn) draw(0, true);
				drawn = key;
				last = now;
				return STILL_MS;
			}
			drawn = '';
			if (now - last < FRAME_MS) return FRAME_MS - (now - last);
			draw(Math.min((now - last) / 1000, 0.25), false);
			last = now;
		}

		const observer = new ResizeObserver(resize);
		observer.observe(canvas);
		const stop = frameLoop(canvas, frame);
		return () => {
			stop();
			observer.disconnect();
		};
	});
</script>

<div class="scope" aria-hidden="true">
	<canvas bind:this={canvas}></canvas>
</div>

<style>
	/* La grille d'un écran d'oscilloscope : un axe au milieu, des divisions discrètes. */
	.scope {
		height: 100%;
		min-height: 2.5rem;
		overflow: hidden;
		border: 1px solid var(--color-line-soft);
		background:
			linear-gradient(var(--color-line-soft), var(--color-line-soft)) center / 100% 1px no-repeat,
			repeating-linear-gradient(
				90deg,
				transparent 0 calc(10% - 1px),
				color-mix(in srgb, var(--color-line-soft) 50%, transparent) calc(10% - 1px) 10%
			),
			repeating-linear-gradient(
				0deg,
				transparent 0 calc(25% - 1px),
				color-mix(in srgb, var(--color-line-soft) 50%, transparent) calc(25% - 1px) 25%
			);
	}
	canvas {
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
