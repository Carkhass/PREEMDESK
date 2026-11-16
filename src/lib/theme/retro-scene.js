/**
 * Le fond rétro : un wallpaper synthwave dessiné une seule fois sur un canvas, sans rien qui tourne
 * ensuite. La scène se compose sur une hauteur fixe et s'élargit selon l'écran : le soleil reste au
 * centre, et les massifs suivent les bords, du téléphone à l'écran ultra-large.
 *
 * @typedef {{ acc: string, sec: string, sun: [string, string, string], sky1: string, sky2: string, grid: string }} Palette
 * @typedef {{ ctx: CanvasRenderingContext2D, W: number, t: Palette, layer: () => any }} Scene
 */

/** Hauteur logique de la scène. */
const H = 1080;
/** Largeur en dessous de laquelle les reliefs et le soleil se réduisent. */
const FULL_WIDTH = 1500;
/** Au-delà, le canvas s'étire un peu : un fond n'a pas besoin de plus, et la mémoire compte. */
const MAX_PIXEL_WIDTH = 2560;

/** Générateur à graine fixe : le même fond à chaque dessin. @param {number} seed */
function seeded(seed) {
	let state = seed;
	return () => (state = (state * 9301 + 49297) % 233280) / 233280;
}

/** @param {string} color */
const hex = (color) => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));

/**
 * @param {string} from
 * @param {string} to
 * @param {number} amount
 */
export function mix(from, to, amount) {
	const [a, b] = [hex(from), hex(to)];
	const parts = a.map((value, i) =>
		Math.round(value + (b[i] - value) * amount)
			.toString(16)
			.padStart(2, '0')
	);
	return `#${parts.join('')}`;
}

/**
 * @param {string} color
 * @param {number} opacity
 */
function alpha(color, opacity) {
	const [r, g, b] = hex(color);
	return `rgba(${r},${g},${b},${opacity})`;
}

/**
 * Taille du canvas et largeur logique de la scène pour une fenêtre donnée.
 * @param {number} width
 * @param {number} height
 * @param {number} [ratio] Densité de pixels de l'écran.
 */
export function sceneSize(width, height, ratio = 1) {
	const scale = Math.min(Math.max(ratio, 1), MAX_PIXEL_WIDTH / Math.max(width, 1));
	return {
		pixelWidth: Math.max(1, Math.round(width * scale)),
		pixelHeight: Math.max(1, Math.round(height * scale)),
		logicalWidth: (width / Math.max(height, 1)) * H
	};
}

/**
 * Les traits du soleil : une tranche de lumière qui s'amincit en descendant, pendant que le vide
 * s'élargit. C'est ce dégressif qui donne le coucher de soleil.
 * @param {number} start Haut de la zone, en y.
 * @param {number} end Bas de la zone, en y.
 * @param {number} count
 * @returns {{ y: number, height: number }[]}
 */
export function sunBands(start, end, count) {
	const pitch = (end - start) / count;
	return Array.from({ length: count }, (_, i) => {
		const progress = count > 1 ? i / (count - 1) : 1;
		const height = pitch * (0.1 + 0.72 * progress);
		return { y: start + pitch * (i + 1) - height, height };
	});
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {[number, number][]} points
 */
function polygon(ctx, points) {
	ctx.beginPath();
	points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
	ctx.closePath();
}

/**
 * @param {Scene} scene
 * @param {number} hz
 * @param {number} seed
 */
function sky({ ctx, W, t }, hz, seed) {
	const gradient = ctx.createLinearGradient(0, 0, 0, hz);
	gradient.addColorStop(0, '#04010c');
	gradient.addColorStop(0.42, t.sky1);
	gradient.addColorStop(0.82, t.sky2);
	gradient.addColorStop(1, mix(t.sky2, t.sun[2], 0.55));
	ctx.fillStyle = gradient;
	ctx.fillRect(0, 0, W, hz);
	const rnd = seeded(seed);
	const count = Math.round((W / 1920) * 170);
	for (let i = 0; i < count; i++) {
		const x = rnd() * W;
		const y = rnd() * hz * 0.8;
		const size = rnd() > 0.92 ? 2.4 : rnd() > 0.6 ? 1.5 : 1;
		ctx.fillStyle = `rgba(255,255,255,${(0.25 + rnd() * 0.7) * (1 - y / hz)})`;
		ctx.fillRect(x, y, size, size);
	}
}

/**
 * @param {Scene} scene
 * @param {{ cy: number, r: number, hz: number, bands: number, from: number }} options
 */
function sun({ ctx, W, t, layer }, { cy, r, hz, bands, from }) {
	const cx = W / 2;
	const halo = ctx.createRadialGradient(cx, cy, r * 0.6, cx, cy, r * 2.1);
	halo.addColorStop(0, alpha(t.sun[1], 0.5));
	halo.addColorStop(0.45, alpha(t.sun[2], 0.2));
	halo.addColorStop(1, alpha(t.sun[2], 0));
	ctx.fillStyle = halo;
	ctx.fillRect(cx - r * 2.2, cy - r * 2.2, r * 4.4, r * 4.4);

	const disc = layer();
	const d = disc.getContext('2d');
	const gradient = d.createLinearGradient(0, cy - r, 0, cy + r);
	gradient.addColorStop(0, t.sun[0]);
	gradient.addColorStop(0.55, t.sun[1]);
	gradient.addColorStop(1, t.sun[2]);
	d.fillStyle = gradient;
	d.beginPath();
	d.arc(cx, cy, r, 0, Math.PI * 2);
	d.fill();
	d.globalCompositeOperation = 'destination-out';
	for (const band of sunBands(cy + r * from, Math.min(cy + r, hz), bands)) {
		d.fillRect(cx - r - 2, band.y, r * 2 + 4, band.height);
	}
	ctx.drawImage(disc, 0, 0, W, H);
}

/**
 * @param {Scene} scene
 * @param {number} hz
 */
function ground({ ctx, W, t }, hz) {
	const gradient = ctx.createLinearGradient(0, hz, 0, H);
	gradient.addColorStop(0, mix('#0b0218', t.sky2, 0.3));
	gradient.addColorStop(0.35, '#090214');
	gradient.addColorStop(1, '#020006');
	ctx.fillStyle = gradient;
	ctx.fillRect(0, hz, W, H - hz);
}

/**
 * Le reflet du soleil sur le sol : des bandes qui s'espacent en approchant.
 * @param {Scene} scene
 * @param {number} hz
 * @param {number} r
 * @param {number} length
 */
function reflection({ ctx, W, t }, hz, r, length) {
	const cx = W / 2;
	ctx.save();
	ctx.globalCompositeOperation = 'lighter';
	for (let i = 0; i < 16; i++) {
		const p = i / 15;
		const y = hz + 3 + length * p ** 1.5;
		const width = r * (1.05 - p * 0.6);
		const gradient = ctx.createLinearGradient(cx - width, 0, cx + width, 0);
		gradient.addColorStop(0, alpha(t.sun[2], 0));
		gradient.addColorStop(0.5, alpha(mix(t.sun[1], t.sun[2], p), 0.55 * (1 - p) ** 1.2));
		gradient.addColorStop(1, alpha(t.sun[2], 0));
		ctx.fillStyle = gradient;
		ctx.fillRect(cx - width, y, width * 2, 2 + p * 8);
	}
	ctx.restore();
}

/**
 * @param {Scene} scene
 * @param {number} hz
 * @param {{ rows?: number, gap?: number, strength?: number }} [options]
 */
function grid({ ctx, W, t }, hz, { rows = 15, gap = 190, strength = 1 } = {}) {
	const cx = W / 2;
	const fade = ctx.createLinearGradient(0, hz, 0, H);
	fade.addColorStop(0, alpha(t.grid, 0.22 * strength));
	fade.addColorStop(0.12, alpha(t.grid, 0.62 * strength));
	fade.addColorStop(1, alpha(t.grid, strength));
	const trace = () => {
		ctx.beginPath();
		const rays = Math.ceil(W / (gap * 2.4)) + 4;
		for (let i = -rays; i <= rays; i++) {
			ctx.moveTo(cx, hz);
			ctx.lineTo(cx + i * gap * 2.4, H + 4);
		}
		for (let k = 1; k <= rows; k++) {
			const y = hz + (H - hz) * (k / rows) ** 2.5;
			ctx.moveTo(0, y);
			ctx.lineTo(W, y);
		}
	};
	ctx.save();
	ctx.beginPath();
	ctx.rect(0, hz, W, H - hz);
	ctx.clip();
	ctx.strokeStyle = fade;
	ctx.globalAlpha = 0.2;
	ctx.lineWidth = 6;
	trace();
	ctx.stroke();
	ctx.globalAlpha = 1;
	ctx.lineWidth = 1.6;
	trace();
	ctx.stroke();
	ctx.restore();
	const dim = ctx.createLinearGradient(0, H - 140, 0, H);
	dim.addColorStop(0, 'rgba(0,0,0,0)');
	dim.addColorStop(1, 'rgba(0,0,0,0.55)');
	ctx.fillStyle = dim;
	ctx.fillRect(0, H - 140, W, 140);
}

/**
 * @param {Scene} scene
 * @param {string} color
 * @param {number} hz
 * @param {number} [spread]
 */
function horizonLine({ ctx, W }, color, hz, spread = 26) {
	const gradient = ctx.createLinearGradient(0, hz - spread, 0, hz + spread);
	gradient.addColorStop(0, alpha(color, 0));
	gradient.addColorStop(0.5, alpha(color, 0.55));
	gradient.addColorStop(1, alpha(color, 0));
	ctx.fillStyle = gradient;
	ctx.fillRect(0, hz - spread, W, spread * 2);
	ctx.fillStyle = mix(color, '#ffffff', 0.45);
	ctx.fillRect(0, hz - 1, W, 2);
}

/**
 * Une crête en dents de scie : `height(x)` donne l'enveloppe, le hasard place les pics.
 * @param {() => number} rnd
 * @param {number} x0
 * @param {number} x1
 * @param {number} step
 * @param {(x: number) => number} height
 * @returns {[number, number][]}
 */
function ridge(rnd, x0, x1, step, height) {
	/** @type {[number, number][]} */
	const points = [];
	let up = true;
	for (let x = x0; x <= x1 + step; x += step * (0.65 + rnd() * 0.7)) {
		points.push([x, height(x) * (up ? 0.72 + rnd() * 0.28 : 0.34 + rnd() * 0.26)]);
		up = !up;
	}
	return points;
}

/**
 * Des montagnes en polygones : une facette s'éclaire si elle regarde le soleil, ses arêtes restent
 * visibles et la crête s'allume.
 * @param {Scene} scene
 * @param {() => number} rnd
 * @param {number} hz
 * @param {[number, number][]} points
 * @param {{ body: string, rim: string, edge: string, ridgeWidth?: number, glow?: number, edgeAlpha?: number }} style
 */
function range({ ctx, W }, rnd, hz, points, style) {
	const { body, rim, edge, ridgeWidth = 2, glow = 12, edgeAlpha = 0.5 } = style;
	const cx = W / 2;
	/** @type {[number, number][]} */
	const top = points.map(([x, h]) => [x, hz - h]);
	/** @type {[number, number][]} */
	const middle = points.map(([x, h]) => [x + (rnd() - 0.5) * 70, hz - h * (0.42 + rnd() * 0.2)]);
	/** @type {[number, number][]} */
	const base = points.map(([x]) => [x + (rnd() - 0.5) * 70, hz + 1]);
	/**
	 * @param {[number, number]} a
	 * @param {[number, number]} b
	 * @param {[number, number]} c
	 */
	const facet = (a, b, c) => {
		const towardSun = (a[0] + b[0] + c[0]) / 3 < cx ? 1 : -1;
		const slope = Math.sign(b[0] - a[0]) * Math.sign(a[1] - b[1] || 1);
		const light = slope * towardSun > 0 ? 0.55 + rnd() * 0.45 : rnd() * 0.22;
		polygon(ctx, [a, b, c]);
		ctx.fillStyle = mix(body, rim, light * 0.62);
		ctx.fill();
		ctx.strokeStyle = alpha(edge, edgeAlpha * (0.5 + rnd() * 0.5));
		ctx.lineWidth = 1;
		ctx.stroke();
	};
	for (let i = 0; i < top.length - 1; i++) {
		facet(top[i], top[i + 1], middle[i]);
		facet(top[i + 1], middle[i + 1], middle[i]);
		facet(middle[i], middle[i + 1], base[i]);
		facet(middle[i + 1], base[i + 1], base[i]);
		ctx.strokeStyle = alpha(edge, edgeAlpha);
		ctx.beginPath();
		ctx.moveTo(...top[i]);
		ctx.lineTo(...middle[i]);
		ctx.lineTo(...base[i]);
		ctx.stroke();
	}
	ctx.save();
	ctx.beginPath();
	top.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
	ctx.strokeStyle = edge;
	ctx.lineWidth = ridgeWidth;
	ctx.shadowColor = edge;
	ctx.shadowBlur = glow;
	ctx.stroke();
	ctx.restore();
}

/**
 * Le soleil dans une vallée, entre deux massifs.
 * @param {Scene} scene
 */
function mountains(scene) {
	const { W, t } = scene;
	const hz = 640;
	const rnd = seeded(21);
	const fit = Math.min(1, Math.max(0.55, W / FULL_WIDTH));
	const r = Math.min(330, W * 0.42);
	sky(scene, hz, 3);
	sun(scene, { cy: hz - 130 * (r / 330), r, hz, bands: 11, from: -0.62 });
	/** @param {number} peak */
	const envelope = (peak) => (/** @type {number} */ x) => {
		const d = Math.abs(x - W / 2) / (W / 2);
		return d < 0.26 ? 0 : peak * fit * Math.min(1, (d - 0.26) / 0.5) ** 0.75;
	};
	range(scene, rnd, hz, ridge(rnd, -60, W + 60, 96, envelope(250)), {
		body: mix(t.sky1, '#000000', 0.25),
		rim: t.sky2,
		edge: mix(t.grid, t.sky2, 0.42),
		glow: 6,
		ridgeWidth: 1.5,
		edgeAlpha: 0.28
	});
	range(scene, rnd, hz, ridge(rnd, -80, W + 80, 150, envelope(400)), {
		body: '#070212',
		rim: mix(t.sky2, t.sun[2], 0.4),
		edge: t.grid
	});
	ground(scene, hz);
	reflection(scene, hz, r, 300);
	grid(scene, hz);
	horizonLine(scene, t.grid, hz);
}

/**
 * Dessine le fond. `createCanvas` existe pour les tests, où le DOM manque.
 * @param {any} canvas
 * @param {{ palette: Palette, logicalWidth: number, createCanvas?: () => any }} options
 */
export function drawRetroScene(canvas, { palette, logicalWidth, createCanvas }) {
	const ctx = canvas.getContext('2d');
	if (!ctx) return;
	const scale = canvas.height / H;
	const layer = () => {
		const made = createCanvas ? createCanvas() : document.createElement('canvas');
		made.width = canvas.width;
		made.height = canvas.height;
		made.getContext('2d')?.setTransform(scale, 0, 0, scale, 0, 0);
		return made;
	};
	ctx.setTransform(scale, 0, 0, scale, 0, 0);
	mountains({ ctx, W: logicalWidth, t: palette, layer });
}
