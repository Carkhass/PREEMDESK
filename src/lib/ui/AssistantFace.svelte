<script module>
	import portrait from './assistant-portrait.jpg';

	/** La trame est tirée du portrait à cette taille, une fois par page. */
	const W = 168;
	const H = 200;

	/** @typedef {{ u: number, v: number, signal: number, accent: boolean }} Sample */
	/** @typedef {{ samples: Sample[], streams: { u: number, speed: number, phase: number, alpha: number, w: number }[], particles: { u: number, v: number, size: number, cyan: boolean, phase: number }[] }} Engram */

	/** @param {number} x @param {number} y */
	function hash(x, y) {
		const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
		return n - Math.floor(n);
	}

	/**
	 * Le portrait en trame : un point par case, plus vif sur les contours, qui s'efface en bas et à droite. Les
	 * points sont rangés ligne par ligne : ceux d'une bande horizontale se suivent.
	 * @param {HTMLImageElement} image
	 * @returns {Engram}
	 */
	function sample(image) {
		const off = document.createElement('canvas');
		off.width = W;
		off.height = H;
		const context = /** @type {CanvasRenderingContext2D} */ (off.getContext('2d'));
		context.drawImage(image, 0, 0, W, H);
		const data = context.getImageData(0, 0, W, H).data;
		/** @param {number} x @param {number} y */
		const lum = (x, y) => {
			const i = (Math.min(H - 1, y) * W + Math.min(W - 1, x)) * 4;
			return (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255;
		};
		/** @type {Sample[]} */
		const samples = [];
		for (let y = 3; y < H - 3; y += 2.3) {
			for (let x = 3; x < W - 3; x += 1.8) {
				const ix = Math.round(x);
				const iy = Math.round(y);
				const light = lum(ix, iy);
				const edge = Math.abs(light - lum(ix + 1, iy)) + Math.abs(light - lum(ix, iy + 1));
				const u = x / W;
				const v = y / H;
				const rnd = hash(x, y);
				if (v > 0.84 && rnd < ((v - 0.84) / 0.15) * 0.9) continue;
				if (u > 0.84 && v > 0.55 && rnd < ((u - 0.84) / 0.15) * 0.72) continue;
				const signal = Math.min(1.25, light * 0.95 + edge * 1.45);
				if (signal < 0.085 || (signal < 0.17 && rnd > 0.52)) continue;
				const accent =
					edge > 0.24 && light > 0.35 && u > 0.32 && u < 0.72 && v > 0.28 && v < 0.65 && rnd > 0.52;
				samples.push({ u, v: v + light * 0.006, signal, accent });
			}
		}
		const streams = [
			{ u: 0.34, speed: 0.24, phase: 0.4, alpha: 0.52, w: 0.85 },
			{ u: 0.41, speed: 0.33, phase: 1.8, alpha: 0.72, w: 1.15 },
			{ u: 0.49, speed: 0.27, phase: 3.1, alpha: 0.58, w: 0.95 },
			{ u: 0.58, speed: 0.21, phase: 4.5, alpha: 0.38, w: 0.75 },
			{ u: 0.69, speed: 0.3, phase: 2.4, alpha: 0.3, w: 0.7 }
		];
		const particles = Array.from({ length: 48 }, (_, i) => ({
			u: 0.64 + hash(i, 17) * 0.3,
			v: 0.68 + hash(i, 31) * 0.28,
			size: 0.75 + hash(i, 7) * 1.25,
			cyan: hash(i, 43) > 0.46,
			phase: hash(i, 59) * Math.PI * 2
		}));
		return { samples, streams, particles };
	}

	/** @type {Promise<Engram> | undefined} */
	let engram;
	const loadEngram = () =>
		(engram ??= new Promise((resolve, reject) => {
			const image = new Image();
			image.onload = () => resolve(sample(image));
			image.onerror = reject;
			image.src = portrait;
		}));

	/** Rouge Blackwall, reflets clairs, éclats cyan ; éteint, tout en gris. */
	const PALETTES = {
		on: { main: [255, 16, 58], hi: [255, 225, 236], accent: [0, 240, 255] },
		off: { main: [138, 138, 138], hi: [200, 200, 200], accent: [138, 138, 138] }
	};
	const FRAME_MS = 33;
</script>

<script>
	import { frameLoop, STILL_MS } from '#lib/fx/frame-loop.js';

	/**
	 * L'engramme de l'assistant : son portrait en trame de points rouges derrière le mur, traversé de filets
	 * cyan. Au repos, un accroc toutes les 6,5 s ; quand il lit, une onde de scan le balaie ; en alerte (un
	 * échec), le fond rougit et une bande glitchée le parcourt ; éteint, il est gris et immobile. Figé sous
	 * `prefers-reduced-motion`, en mode léger ou sans animations, où l'état se lit encore (trait de lecture,
	 * fond rouge).
	 * @type {{ mood?: 'idle' | 'reading' | 'alert' | 'off' }}
	 */
	let { mood = 'idle' } = $props();

	/** @type {HTMLCanvasElement | undefined} */
	let canvas = $state();

	$effect(() => {
		if (!canvas) return;
		const node = canvas;
		const context = /** @type {CanvasRenderingContext2D} */ (node.getContext('2d'));
		const reduced = matchMedia('(prefers-reduced-motion: reduce)');
		const isStill = () => reduced.matches || !!node.closest('.still, .light');
		/** @type {Engram | undefined} */
		let data;
		/** Le portrait sans mouvement, à la taille de l'écran : chaque image n'y ajoute que ce qui bouge. */
		const base = document.createElement('canvas');
		let baseKey = '';
		let width = 0;
		let height = 0;
		let ratio = 1;
		let last = 0;
		let drawn = '';

		/** @param {number[]} from @param {number[]} to @param {number} k */
		const mix = (from, to, k) => from.map((value, i) => Math.round(value + (to[i] - value) * k));

		/** @param {Sample} p @param {typeof PALETTES.on} pal */
		function colorOf(p, pal) {
			const k = Math.max(0, Math.min(1, Math.pow(p.signal, 1.35)) - 0.45) * 1.5;
			const color = mix(pal.main, pal.hi, k);
			return p.accent ? mix(color, pal.accent, 0.55) : color;
		}

		/** @param {CanvasRenderingContext2D} ctx @param {Sample} p @param {number[]} color @param {number} alpha */
		function dot(ctx, p, color, alpha) {
			const scale = width / 220;
			const w = (1 + p.signal * 1.3) * scale;
			const h = Math.max(0.7, (0.8 + p.signal * 0.45) * scale);
			ctx.fillStyle = `rgba(${color[0]},${color[1]},${color[2]},${alpha.toFixed(2)})`;
			ctx.fillRect(p.u * width - w / 2, p.v * height - h / 2, w, h);
		}

		/** @param {typeof PALETTES.on} pal */
		function paintBase(pal) {
			const key = `${width}x${height}@${ratio}:${pal === PALETTES.off}`;
			if (key === baseKey || !data) return;
			baseKey = key;
			base.width = node.width;
			base.height = node.height;
			const ctx = /** @type {CanvasRenderingContext2D} */ (base.getContext('2d'));
			ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
			for (const p of data.samples)
				dot(ctx, p, colorOf(p, pal), Math.min(1, 0.16 + p.signal * 0.85));
		}

		/** Les points dont la hauteur tombe dans [from, to] : un morceau contigu de la liste. @param {number} from @param {number} to */
		function band(from, to) {
			const samples = /** @type {Engram} */ (data).samples;
			let lo = 0;
			let hi = samples.length;
			while (lo < hi) {
				const mid = (lo + hi) >> 1;
				if (samples[mid].v < from) lo = mid + 1;
				else hi = mid;
			}
			let end = lo;
			while (end < samples.length && samples[end].v <= to) end++;
			return samples.slice(lo, end);
		}

		/** @param {number} t En secondes. @param {string} state */
		function paint(t, state) {
			if (!data || !width) return;
			const pal = state === 'off' ? PALETTES.off : PALETTES.on;
			const [ar, ag, ab] = pal.accent;
			const scale = width / 220;
			paintBase(pal);
			context.setTransform(1, 0, 0, 1, 0, 0);
			context.clearRect(0, 0, node.width, node.height);
			context.setTransform(ratio, 0, 0, ratio, 0, 0);

			const [mr, mg, mb] = pal.main;
			const glow = context.createRadialGradient(
				width * 0.48,
				height * 0.34,
				2,
				width * 0.48,
				height * 0.38,
				width * 0.54
			);
			glow.addColorStop(
				0,
				`rgba(${mr},${mg},${mb},${state === 'alert' ? 0.34 : state === 'off' ? 0.08 : 0.22})`
			);
			glow.addColorStop(1, 'rgba(0,0,0,0)');
			context.fillStyle = glow;
			context.fillRect(0, 0, width, height);

			// L'accroc : une bande du portrait décalée d'un coup sec, au repos toutes les 6,5 s, en alerte sans arrêt.
			const cycle = t % 6.5;
			const tear =
				state === 'idle' && cycle > 5.75 && cycle < 6.25
					? { v: 0.39, dx: Math.sin(t * 62) * 2.8 * scale }
					: state === 'alert'
						? { v: (t * 1.45) % 1, dx: Math.sin(t * 85) * 3.2 * scale }
						: null;
			context.setTransform(1, 0, 0, 1, 0, 0);
			if (tear) {
				const top = Math.max(0, Math.round((tear.v - 0.045) * node.height));
				const bottom = Math.min(node.height, Math.round((tear.v + 0.045) * node.height));
				const dx = Math.round(tear.dx * ratio);
				if (top > 0) context.drawImage(base, 0, 0, node.width, top, 0, 0, node.width, top);
				if (bottom > top)
					context.drawImage(
						base,
						0,
						top,
						node.width,
						bottom - top,
						dx,
						top,
						node.width,
						bottom - top
					);
				if (bottom < node.height)
					context.drawImage(
						base,
						0,
						bottom,
						node.width,
						node.height - bottom,
						0,
						bottom,
						node.width,
						node.height - bottom
					);
			} else context.drawImage(base, 0, 0);
			context.setTransform(ratio, 0, 0, ratio, 0, 0);
			if (state === 'off') return;

			// Il lit : une onde cyan descend le visage ; figé, un trait à hauteur des yeux.
			const reading = state === 'reading';
			const scan = t ? ((t * 0.62) % 1.15) - 0.08 : 0.42;
			if (reading) {
				for (const p of band(scan - 0.05, scan + 0.05)) {
					const k = 1 - Math.abs(p.v - scan) / 0.05;
					dot(
						context,
						p,
						mix(colorOf(p, pal), pal.accent, k),
						Math.min(1, 0.16 + p.signal * 0.85 + k * 0.42)
					);
				}
			}

			context.save();
			context.globalCompositeOperation = 'lighter';
			const pace = reading ? 2.6 : state === 'alert' ? 3.2 : 1;
			const boost = reading || tear ? 1.45 : 1;
			for (const s of data.streams) {
				const x = s.u * width;
				const y = ((t * s.speed * pace + s.phase) % 1) * height * 0.65;
				const length = height * 0.42;
				const alpha = Math.min(0.85, s.alpha * boost);
				const line = context.createLinearGradient(x, y - length * 0.4, x, y + length);
				line.addColorStop(0, `rgba(${ar},${ag},${ab},0)`);
				line.addColorStop(0.5, `rgba(${ar},${ag},${ab},${alpha.toFixed(2)})`);
				line.addColorStop(0.8, `rgba(225,252,255,${(alpha * 0.75).toFixed(2)})`);
				line.addColorStop(1, `rgba(${ar},${ag},${ab},0)`);
				context.strokeStyle = line;
				context.lineWidth = Math.max(0.65, s.w * scale);
				context.beginPath();
				context.moveTo(x, 0);
				context.lineTo(x, height);
				context.stroke();
			}
			if (reading && scan > 0 && scan < 1) {
				const y = scan * height;
				const line = context.createLinearGradient(width * 0.1, y, width * 0.9, y);
				line.addColorStop(0, `rgba(${ar},${ag},${ab},0)`);
				line.addColorStop(0.5, `rgba(${ar},${ag},${ab},0.88)`);
				line.addColorStop(1, `rgba(${ar},${ag},${ab},0)`);
				context.strokeStyle = line;
				context.lineWidth = Math.max(1, 1.5 * scale);
				context.beginPath();
				context.moveTo(width * 0.1, y);
				context.lineTo(width * 0.9, y);
				context.stroke();
			}
			for (const p of data.particles) {
				const x = p.u * width + Math.sin(t * 1.4 + p.phase) * 1.3 * scale;
				const y = p.v * height - Math.abs(Math.cos(t * 0.9 + p.phase)) * 2 * scale;
				const alpha = 0.3 + 0.5 * (0.5 + 0.5 * Math.sin(t * 2 + p.phase));
				const [r, g, b] = p.cyan ? pal.accent : pal.main;
				context.fillStyle = `rgba(${r},${g},${b},${alpha.toFixed(2)})`;
				const size = Math.max(0.75, p.size * scale);
				context.fillRect(x, y, size, size);
			}
			context.restore();
		}

		function resize() {
			ratio = Math.min(devicePixelRatio || 1, 2);
			width = node.clientWidth;
			height = node.clientHeight;
			node.width = Math.round(width * ratio);
			node.height = Math.round(height * ratio);
			drawn = '';
		}

		/** @param {number} now */
		function frame(now) {
			// Figé, ou éteint : redessiné seulement quand son état ou sa taille change.
			const still = isStill() || mood === 'off';
			if (still) {
				const next = `${mood}:${width}x${height}:${!!data}`;
				if (next !== drawn) {
					drawn = next;
					paint(0, mood);
				}
				return STILL_MS;
			}
			drawn = '';
			if (now - last < FRAME_MS) return FRAME_MS - (now - last);
			last = now;
			paint(now / 1000, mood);
			return FRAME_MS;
		}

		let alive = true;
		loadEngram().then(
			(loaded) => alive && (data = loaded),
			() => {}
		);
		const observer = new ResizeObserver(resize);
		observer.observe(node);
		const stop = frameLoop(node, frame);
		return () => {
			alive = false;
			stop();
			observer.disconnect();
		};
	});
</script>

<canvas bind:this={canvas} class="face" aria-hidden="true"></canvas>

<style>
	.face {
		display: block;
		width: 100%;
		aspect-ratio: 168 / 200;
	}
</style>
