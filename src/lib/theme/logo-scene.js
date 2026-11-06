import { FRAME, LETTERS, OFFSET, parseOutline, SKEW, SLICE, UNDERLINE } from './brand.js';
import { mix } from './retro-scene.js';

/**
 * Le fond « logo » : le badge PREEMDESK en grand, posé au-dessus d'un sol en grille où il se reflète.
 * Dessiné une seule fois, aux couleurs du thème.
 *
 * @typedef {{ acc: string, sec: string, stops: string[] | null, sky1?: string, sky2?: string }} BrandColors
 * @typedef {'fill' | 'neon'} LogoStyle
 */

const H = 1080;
/** Largeur du badge, contour décalé compris, en unités du logo. */
const BADGE_WIDTH = 853;
const BADGE_CENTER = { x: 359.5, y: 54 };
const FRAME_SHAPE = parseOutline(FRAME);
const LETTER_SHAPES = LETTERS.map(parseOutline);
const TAGLINE = 'A PREEM DASHBOARD FOR YOUR HOMELAB, CHOOM.';
const DARK = '#110e1f';

/**
 * @param {string} color
 * @param {number} opacity
 */
function alpha(color, opacity) {
	const value = color.replace('#', '');
	const [r, g, b] = [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16));
	return `rgba(${r},${g},${b},${opacity})`;
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {[number, number][][]} shapes
 */
function trace(ctx, shapes) {
	ctx.beginPath();
	for (const shape of shapes) {
		shape.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
		ctx.closePath();
	}
}

/**
 * Les couleurs du badge : le dégradé du thème s'il en a un, sinon son accent. Le contour décalé prend
 * la couleur qui tranche : la fin du dégradé, ou la seconde couleur.
 * @param {BrandColors} colors
 */
export function badgeColors({ acc, sec, stops }) {
	return {
		fill: stops ?? [acc],
		offset: stops ? stops[stops.length - 1] : sec,
		line: stops ?? [sec, acc]
	};
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {string[]} colors
 */
function gradient(ctx, colors) {
	if (colors.length === 1) return colors[0];
	const fill = ctx.createLinearGradient(-67, 0, 778, 0);
	colors.forEach((color, i) => fill.addColorStop(i / (colors.length - 1), color));
	return fill;
}

/**
 * Les lettres, penchées, avec leur tranche décalée.
 * @param {CanvasRenderingContext2D} ctx
 * @param {(shapes: [number, number][][]) => void} paint
 */
function letters(ctx, paint) {
	ctx.save();
	ctx.transform(1, 0, SKEW, 1, 0, 0);
	for (const [top, bottom, shift] of [
		[-20, SLICE.top, 0],
		[SLICE.bottom, 124, 0],
		[SLICE.top, SLICE.bottom, SLICE.shift]
	]) {
		ctx.save();
		ctx.beginPath();
		ctx.rect(-80, top, 892, bottom - top);
		ctx.clip();
		ctx.translate(shift, 0);
		for (const shape of LETTER_SHAPES) paint(shape);
		ctx.restore();
	}
	ctx.restore();
}

/**
 * Le badge, dans le repère du logo.
 * @param {CanvasRenderingContext2D} ctx
 * @param {BrandColors} theme
 * @param {LogoStyle} style
 */
function badge(ctx, theme, style) {
	const colors = badgeColors(theme);
	ctx.save();
	ctx.translate(OFFSET, OFFSET);
	trace(ctx, FRAME_SHAPE);
	ctx.strokeStyle = colors.offset;
	ctx.lineWidth = 3;
	ctx.stroke();
	ctx.restore();

	if (style === 'neon') {
		trace(ctx, FRAME_SHAPE);
		ctx.fillStyle = DARK;
		ctx.fill();
		ctx.save();
		ctx.strokeStyle = gradient(ctx, colors.line);
		ctx.lineWidth = 4;
		ctx.shadowColor = colors.line[Math.floor(colors.line.length / 2)];
		ctx.shadowBlur = 18;
		ctx.stroke();
		ctx.restore();
		for (const [x, y, w, h] of UNDERLINE) {
			ctx.fillStyle = alpha(theme.sec, 0.85);
			ctx.fillRect(x, y, w, h);
		}
		// Les franges rouge et cyan de l'identité, puis le tracé aux couleurs du thème.
		for (const [dx, color, width] of [
			[-3, 'rgba(255,26,26,0.55)', 3],
			[3, 'rgba(58,214,224,0.55)', 3]
		]) {
			ctx.save();
			ctx.translate(Number(dx), 0);
			letters(ctx, (shape) => {
				trace(ctx, shape);
				ctx.strokeStyle = String(color);
				ctx.lineWidth = Number(width);
				ctx.stroke();
			});
			ctx.restore();
		}
		ctx.save();
		ctx.shadowColor = colors.line[0];
		ctx.shadowBlur = 10;
		letters(ctx, (shape) => {
			trace(ctx, shape);
			ctx.strokeStyle = gradient(ctx, colors.line);
			ctx.lineWidth = 4;
			ctx.stroke();
		});
		ctx.restore();
		return;
	}

	trace(ctx, FRAME_SHAPE);
	ctx.fillStyle = gradient(ctx, colors.fill);
	ctx.fill();
	// Les lignes de balayage du badge.
	ctx.save();
	trace(ctx, FRAME_SHAPE);
	ctx.clip();
	ctx.fillStyle = alpha(DARK, 0.13);
	for (let y = -28; y < 134; y += 7) ctx.fillRect(-67, y, 845, 2);
	ctx.restore();
	for (const [x, y, w, h] of UNDERLINE) {
		ctx.fillStyle = alpha(DARK, 0.85);
		ctx.fillRect(x, y, w, h);
	}
	letters(ctx, (shape) => {
		trace(ctx, shape);
		ctx.fillStyle = DARK;
		ctx.fill('evenodd');
	});
}

/**
 * @param {any} canvas
 * @param {{ theme: BrandColors, style: string, logicalWidth: number, createCanvas?: () => any }} options
 */
export function drawLogoScene(canvas, { theme, style, logicalWidth: W, createCanvas }) {
	const ctx = canvas.getContext('2d');
	if (!ctx) return;
	const scale = canvas.height / H;
	ctx.setTransform(scale, 0, 0, scale, 0, 0);
	const look = style === 'neon' ? 'neon' : 'fill';
	const glow = theme.stops ? theme.stops[1] : theme.acc;
	const sky1 = theme.sky1 ?? '#140a3a';
	const sky2 = theme.sky2 ?? '#5a1a6a';
	const hz = 680;
	const cy = 360;

	// Le ciel du thème, comme au crépuscule du fond rétro, et un halo d'accent derrière le badge.
	const sky = ctx.createLinearGradient(0, 0, 0, hz);
	sky.addColorStop(0, '#04020b');
	sky.addColorStop(0.55, mix('#04020b', sky1, 0.85));
	sky.addColorStop(1, mix(sky1, sky2, 0.75));
	ctx.fillStyle = sky;
	ctx.fillRect(0, 0, W, hz);
	const halo = ctx.createRadialGradient(W / 2, cy, 60, W / 2, cy, Math.max(W, H) * 0.5);
	halo.addColorStop(0, alpha(glow, 0.2));
	halo.addColorStop(0.45, alpha(glow, 0.05));
	halo.addColorStop(1, alpha(glow, 0));
	ctx.fillStyle = halo;
	ctx.fillRect(0, 0, W, H);

	// Une trame de points, comme un écran vu de près.
	ctx.fillStyle = 'rgba(255,255,255,0.06)';
	for (let y = 24; y < hz - 20; y += 30) {
		for (let x = (W / 2) % 30; x < W; x += 30) ctx.fillRect(x, y, 2, 2);
	}

	// Le badge, aussi large que l'écran le permet.
	const width = Math.min(W * 0.84, 1460);
	const s = width / BADGE_WIDTH;
	const colors = badgeColors(theme);
	const place = () => {
		ctx.translate(W / 2, cy);
		ctx.scale(s, s);
		ctx.translate(-BADGE_CENTER.x, -BADGE_CENTER.y);
	};

	// Le sol, et le reflet du badge sur lui.
	const ground = ctx.createLinearGradient(0, hz, 0, H);
	ground.addColorStop(0, mix('#07050f', glow, 0.08));
	ground.addColorStop(1, '#020106');
	ctx.fillStyle = ground;
	ctx.fillRect(0, hz, W, H - hz);
	const layer = createCanvas ? createCanvas() : document.createElement('canvas');
	layer.width = canvas.width;
	layer.height = canvas.height;
	const l = layer.getContext('2d');
	l.setTransform(scale, 0, 0, scale, 0, 0);
	l.save();
	l.translate(W / 2, cy);
	l.scale(s, s);
	l.translate(-BADGE_CENTER.x, -BADGE_CENTER.y);
	badge(l, theme, look);
	l.restore();
	ctx.save();
	ctx.beginPath();
	ctx.rect(0, hz, W, H - hz);
	ctx.clip();
	ctx.translate(0, hz * 2);
	ctx.scale(1, -1);
	ctx.globalAlpha = 0.16;
	ctx.drawImage(layer, 0, 0, W, H);
	ctx.restore();
	const fade = ctx.createLinearGradient(0, hz, 0, H);
	fade.addColorStop(0, 'rgba(2,1,6,0.2)');
	fade.addColorStop(0.55, 'rgba(2,1,6,0.95)');
	fade.addColorStop(1, 'rgba(2,1,6,1)');
	ctx.fillStyle = fade;
	ctx.fillRect(0, hz, W, H - hz);

	// La grille du sol, discrète : la vedette, c'est le logo.
	ctx.save();
	ctx.beginPath();
	ctx.rect(0, hz, W, H - hz);
	ctx.clip();
	const line = ctx.createLinearGradient(0, hz, 0, H);
	line.addColorStop(0, alpha(theme.sec, 0.05));
	line.addColorStop(1, alpha(theme.sec, 0.4));
	ctx.strokeStyle = line;
	ctx.lineWidth = 1.2;
	ctx.beginPath();
	const rays = Math.ceil(W / 260) + 4;
	for (let i = -rays; i <= rays; i++) {
		ctx.moveTo(W / 2, hz);
		ctx.lineTo(W / 2 + i * 260, H + 4);
	}
	for (let k = 1; k <= 9; k++) {
		const y = hz + (H - hz) * (k / 9) ** 2.2;
		ctx.moveTo(0, y);
		ctx.lineTo(W, y);
	}
	ctx.stroke();
	ctx.restore();
	// L'horizon s'allume là où le ciel touche le sol.
	const edge = ctx.createLinearGradient(0, hz - 22, 0, hz + 22);
	edge.addColorStop(0, alpha(theme.sec, 0));
	edge.addColorStop(0.5, alpha(theme.sec, 0.3));
	edge.addColorStop(1, alpha(theme.sec, 0));
	ctx.fillStyle = edge;
	ctx.fillRect(0, hz - 22, W, 44);
	ctx.fillStyle = alpha(theme.sec, 0.75);
	ctx.fillRect(0, hz - 1, W, 1.5);

	// Les échos du cadre, de plus en plus loin derrière le badge.
	for (let i = 4; i >= 1; i--) {
		ctx.save();
		ctx.translate(W / 2, cy - i * 26 * s);
		const echo = s * (1 - i * 0.07);
		ctx.scale(echo, echo);
		ctx.translate(-BADGE_CENTER.x, -BADGE_CENTER.y);
		trace(ctx, FRAME_SHAPE);
		ctx.strokeStyle = alpha(i % 2 ? colors.offset : theme.sec, 0.34 - i * 0.06);
		ctx.lineWidth = 2 / echo;
		ctx.stroke();
		ctx.restore();
	}

	// Le badge lui-même.
	ctx.save();
	place();
	badge(ctx, theme, look);
	ctx.restore();

	// Des éclats de signal de part et d'autre, comme un écran qui décroche un instant.
	const left = W / 2 - width / 2;
	const right = W / 2 + width / 2;
	/** @type {[number, number, number, string][]} */
	const sparks = [
		[left - 90 * s, cy - 50 * s, 150 * s, alpha(theme.sec, 0.75)],
		[left - 40 * s, cy - 38 * s, 60 * s, 'rgba(255,26,26,0.8)'],
		[right - 30 * s, cy + 52 * s, 170 * s, alpha(colors.offset, 0.75)],
		[right + 40 * s, cy + 64 * s, 50 * s, alpha(theme.sec, 0.75)]
	];
	for (const [x, y, w, color] of sparks) {
		ctx.fillStyle = color;
		ctx.fillRect(x, y, w, 3 * s);
	}

	// La devise, sous le badge : elle se resserre plutôt que de sortir de l'écran.
	let size = Math.min(22, width / 52);
	ctx.textAlign = 'center';
	ctx.textBaseline = 'alphabetic';
	ctx.fillStyle = 'rgba(255,255,255,0.6)';
	for (;;) {
		ctx.font = `400 ${size}px "JetBrains Mono", ui-monospace, monospace`;
		if ('letterSpacing' in ctx) ctx.letterSpacing = `${size * 0.32}px`;
		const measured = ctx.measureText?.(TAGLINE)?.width;
		if (!measured || measured <= W * 0.9 || size <= 8) break;
		size -= 0.5;
	}
	ctx.fillText(TAGLINE, W / 2, cy + 142 * s + Math.max(size, 13) * 2.4);

	// Des repères aux quatre coins, comme le cadre d'un viseur.
	ctx.strokeStyle = alpha(theme.sec, 0.45);
	ctx.lineWidth = 2;
	const inset = 44;
	const arm = 46;
	for (const [x, y, dx, dy] of [
		[inset, inset, 1, 1],
		[W - inset, inset, -1, 1],
		[inset, H - inset, 1, -1],
		[W - inset, H - inset, -1, -1]
	]) {
		ctx.beginPath();
		ctx.moveTo(x, y + dy * arm);
		ctx.lineTo(x, y);
		ctx.lineTo(x + dx * arm, y);
		ctx.stroke();
	}
}
