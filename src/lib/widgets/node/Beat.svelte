<script>
	import { frameLoop, STILL_MS } from '#lib/fx/frame-loop.js';
	import { untrack } from 'svelte';
	import { heartbeat } from '#lib/fx/ecg.js';
	import { beatHeight, beatsPerMinute, strain } from './views.js';

	/**
	 * Le CPU en battement de cœur : 40 battements par minute au repos, en vert, jusqu'à 180, plus
	 * irréguliers et orange, quand la machine sature. Seul le rythme dit la charge, lissée sur deux
	 * secondes : un relevé isolé ne change pas le battement suivant. Sans animation, le tracé reste figé.
	 * @type {{ value: number | null | undefined }}
	 */
	let { value } = $props();

	/** Vitesse du balayage, en pixels par seconde : un battement par minute fait 110 pixels. */
	const PX_PER_SECOND = 110;
	const STEP_PX = 2;
	const ERASE_PX = 22;
	const PERSISTENCE_S = 4;
	const FRAME_MS = 33;
	const SMOOTH_S = 2;
	/** Les sommets du battement (`heartbeat`) : creux Q, pic R, creux S. */
	const PEAKS = [0.39, 0.42, 0.45];

	/** @type {HTMLCanvasElement | undefined} */
	let canvas = $state();
	/** Le spot du balayage, sur un calque à part : même repère que le tracé, il ne peut pas s'en écarter. */
	/** @type {HTMLCanvasElement | undefined} */
	let spot = $state();

	/** @param {string} hex `#rrggbb` */
	const channels = (hex) =>
		(hex.match(/[0-9a-f]{2}/gi) ?? ['0', '0', '0']).map((h) => parseInt(h, 16));

	/**
	 * @param {number[]} from
	 * @param {number[]} to
	 * @param {number} t
	 */
	const mix = (from, to, t) =>
		`rgb(${from.map((c, i) => Math.round(c + (to[i] - c) * t)).join(',')})`;

	$effect(() => {
		if (!canvas || !spot) return;
		const context = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
		const spotContext = /** @type {CanvasRenderingContext2D} */ (spot.getContext('2d'));
		const style = getComputedStyle(canvas);
		const green = channels(style.getPropertyValue('--color-green').trim() || '#7ad46a');
		const warn = channels(style.getPropertyValue('--color-warn').trim() || '#ff9f1c');
		const reduced = matchMedia('(prefers-reduced-motion: reduce)');
		const isStill = () => reduced.matches || !!canvas?.closest('.still, .light') || document.hidden;

		let width = 0;
		let height = 0;
		let x = 0;
		let phase = 0;
		let beatPx = 100;
		let amplitude = 0.8;
		let color = mix(green, warn, 0);
		// Lu sans s'abonner : un nouveau relevé ne redémarre pas le tracé, la boucle le rejoint en douceur.
		let load = untrack(() => (value ?? 0) / 100);
		/** @type {number[] | null} */
		let previous = null;
		let last = performance.now();

		function nextBeat() {
			// Plus la charge monte, plus les battements sont rapprochés, irréguliers et nerveux.
			const jitter = 1 + (Math.random() - 0.5) * load * 0.35;
			beatPx = ((PX_PER_SECOND * 60) / beatsPerMinute(load)) * jitter;
			// Et plus hauts : un cœur qui force cogne plus fort.
			amplitude = beatHeight(load) * (1 + (Math.random() - 0.5) * load * 0.08);
			color = mix(green, warn, strain(load));
		}

		/** @param {number[][]} points */
		function stroke(points) {
			if (points.length < 2) return;
			context.beginPath();
			points.forEach(([px, py], i) => (i ? context.lineTo(px, py) : context.moveTo(px, py)));
			context.strokeStyle = color;
			context.globalAlpha = 0.28;
			context.lineWidth = 6;
			context.stroke();
			context.globalAlpha = 1;
			context.lineWidth = 2;
			context.stroke();
		}

		/** @param {number} seconds */
		function advance(seconds) {
			if (!width) return;
			context.globalCompositeOperation = 'destination-out';
			context.fillStyle = `rgba(0,0,0,${1 - Math.exp(-seconds / PERSISTENCE_S)})`;
			context.fillRect(0, 0, width, height);
			context.globalCompositeOperation = 'source-over';
			// La ligne de base assez bas pour que le pic d'un cœur à fond touche presque le haut, le creux
			// qui le suit restant dans le cadre.
			const base = height * 0.74;
			let points = previous ? [previous] : [];
			for (let moved = 0; moved < seconds * PX_PER_SECOND; moved += STEP_PX) {
				x += STEP_PX;
				if (x > width) {
					x = 0;
					stroke(points);
					points = [];
				}
				context.clearRect(x + 1, 0, ERASE_PX, height);
				const from = phase;
				phase += STEP_PX / beatPx;
				// Le pic ne fait qu'un ou deux pixels de large : échantillonné au hasard du pas, il sortait
				// tantôt entier, tantôt rogné. Le tracé passe donc par chacun de ses sommets.
				for (const key of PEAKS) {
					if (from < key && key <= phase) {
						const at = x - STEP_PX + ((key - from) / (phase - from)) * STEP_PX;
						points.push([at, base - heartbeat(key) * amplitude * base * 0.95]);
					}
				}
				if (phase >= 1) {
					phase -= 1;
					// Chaque battement garde sa couleur : la trace montre la montée de la charge.
					stroke(points);
					points = points.length ? [/** @type {number[]} */ (points.at(-1))] : [];
					nextBeat();
				}
				points.push([
					x,
					base - heartbeat(phase) * amplitude * base * 0.95 + (Math.random() - 0.5) * 0.6
				]);
			}
			stroke(points);
			previous = points.at(-1) ?? previous;
			drawSpot();
		}

		/** Le point lumineux, au bout exact du trait ; effacé quand le tracé est figé. */
		function drawSpot() {
			spotContext.clearRect(0, 0, width, height);
			if (!previous || isStill()) return;
			spotContext.beginPath();
			spotContext.arc(previous[0], previous[1], 3, 0, Math.PI * 2);
			spotContext.fillStyle = color;
			spotContext.shadowColor = color;
			spotContext.shadowBlur = 8;
			spotContext.fill();
		}

		/** Toute la largeur d'un coup : à l'ouverture, au redimensionnement, et sans animation. */
		function fill() {
			context.clearRect(0, 0, width, height);
			previous = null;
			x = 0;
			nextBeat();
			advance((width / PX_PER_SECOND) * 0.98);
		}

		function resize() {
			if (!canvas) return;
			const ratio = Math.min(devicePixelRatio || 1, 2);
			const box = canvas.getBoundingClientRect();
			if (!box.width) return;
			width = box.width;
			height = box.height;
			for (const layer of [canvas, spot]) {
				if (!layer) continue;
				layer.width = Math.round(width * ratio);
				layer.height = Math.round(height * ratio);
			}
			context.setTransform(ratio, 0, 0, ratio, 0, 0);
			spotContext.setTransform(ratio, 0, 0, ratio, 0, 0);
			context.lineJoin = 'round';
			fill();
		}

		let wasStill = isStill();
		/** @param {number} now */
		function frame(now) {
			const still = isStill();
			if (still) {
				// Figé : un tracé complet, redessiné seulement quand la charge change.
				const target = (value ?? 0) / 100;
				if (!wasStill || Math.abs(target - load) > 0.02) {
					load = target;
					fill();
					drawSpot();
				}
				wasStill = true;
				last = now;
				return STILL_MS;
			}
			wasStill = false;
			if (now - last < FRAME_MS) return FRAME_MS - (now - last);
			const seconds = Math.min((now - last) / 1000, 0.25);
			last = now;
			load += ((value ?? 0) / 100 - load) * Math.min(1, seconds / SMOOTH_S);
			advance(seconds);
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

<div class="beat" aria-hidden="true">
	<canvas bind:this={canvas}></canvas>
	<canvas class="spot" bind:this={spot}></canvas>
</div>

<style>
	.beat {
		position: relative;
		/* Le halo du trait et du spot, au bord droit, ne fait pas défiler la carte en largeur. */
		overflow: hidden;
		height: 100%;
		min-height: 2.5rem;
		border-bottom: 1px solid var(--color-line-soft);
	}
	canvas {
		display: block;
		width: 100%;
		height: 100%;
	}
	.spot {
		position: absolute;
		inset: 0;
	}
</style>
