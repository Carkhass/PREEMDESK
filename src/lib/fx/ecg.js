import { frameLoop, STILL_MS } from './frame-loop.js';
const COLORS = { alert: '#ff1a1a', back: '#7ad46a' };
const PX_PER_SECOND = 300;
const STEP_PX = 2;
const ERASE_PX = 26;
const PERSISTENCE_S = 5;
const FRAME_MS = 33;
const MAX_FRAME_S = 0.25;
export const BEAT_SECONDS = 0.85;

/**
 * @param {number} p
 * @param {number} center
 * @param {number} spread
 * @param {number} level
 */
const bump = (p, center, spread, level) =>
	level * Math.exp(-((p - center) ** 2) / (2 * spread ** 2));

/**
 * Forme d'un battement sur une période : onde P, complexe QRS, onde T.
 * @param {number} p Position dans le battement, de 0 à 1.
 */
export function heartbeat(p) {
	return (
		bump(p, 0.2, 0.028, 0.14) +
		bump(p, 0.39, 0.008, -0.16) +
		bump(p, 0.42, 0.009, 1) +
		bump(p, 0.45, 0.009, -0.3) +
		bump(p, 0.66, 0.05, 0.28)
	);
}

/**
 * Électrocardiogramme de moniteur : une tête balaie de gauche à droite et dessine la courbe, la
 * trace s'estompe derrière elle, et un petit espace efface l'ancien passage devant elle.
 * Sans animation, le tracé reste affiché, immobile, et se redessine d'un coup quand l'alerte se résout.
 * @param {HTMLCanvasElement} canvas
 * @param {{ head: HTMLElement | null | undefined, mode: 'alert' | 'back', still: boolean }} options
 */
export function ecg(canvas, options) {
	const context = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
	let { head, mode, still } = options;
	let width = 0;
	let height = 0;
	let x = 0;
	let phase = 0;
	let amplitude = 0.1;
	let beatPx = PX_PER_SECOND * BEAT_SECONDS;
	/** @type {number[] | null} */
	let previous = null;
	let last = performance.now();

	function nextBeat() {
		if (mode === 'alert') {
			// Quasi plat : de tout petits battements, un peu irréguliers.
			amplitude = 0.09 + Math.random() * 0.05;
			beatPx = PX_PER_SECOND * BEAT_SECONDS * (0.85 + Math.random() * 0.3);
		} else {
			amplitude = 0.9;
			beatPx = PX_PER_SECOND * BEAT_SECONDS;
		}
	}

	/** @param {number[][]} points */
	function stroke(points) {
		context.beginPath();
		points.forEach(([px, py], i) => (i ? context.lineTo(px, py) : context.moveTo(px, py)));
		context.strokeStyle = COLORS[mode];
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

		const middle = height / 2;
		const points = previous ? [previous] : [];
		for (let moved = 0; moved < seconds * PX_PER_SECOND; moved += STEP_PX) {
			x += STEP_PX;
			if (x > width) {
				x = 0;
				if (points.length) stroke(points);
				points.length = 0;
			}
			context.clearRect(x + 1, 0, ERASE_PX, height);
			phase += STEP_PX / beatPx;
			if (phase >= 1) {
				phase -= 1;
				nextBeat();
			}
			const noise = (Math.random() - 0.5) * 0.8;
			points.push([x, middle - heartbeat(phase) * amplitude * middle * 0.95 + noise]);
		}
		if (points.length) stroke(points);
		previous = points.at(-1) ?? previous;
		// Le point suit le trait, crêtes comprises, comme le spot d'un vieux moniteur.
		if (head && previous) head.style.transform = `translate(${x}px, ${previous[1]}px)`;
	}

	/** Le trait occupe toute la largeur d'un coup. */
	function fill() {
		context.clearRect(0, 0, width, height);
		previous = null;
		x = 0;
		advance((width / PX_PER_SECOND) * 1.02);
	}

	function resize() {
		const ratio = Math.min(devicePixelRatio || 1, 2);
		const box = canvas.getBoundingClientRect();
		if (!box.width) return;
		width = box.width;
		height = box.height;
		canvas.width = Math.round(width * ratio);
		canvas.height = Math.round(height * ratio);
		context.setTransform(ratio, 0, 0, ratio, 0, 0);
		context.lineJoin = 'round';
		fill();
	}

	/** @param {number} now */
	function frame(now) {
		if (still || document.hidden) return STILL_MS;
		if (now - last < FRAME_MS) return FRAME_MS - (now - last);
		const seconds = Math.min((now - last) / 1000, MAX_FRAME_S);
		last = now;
		advance(seconds);
	}

	const observer = new ResizeObserver(resize);
	observer.observe(canvas);
	nextBeat();
	const stop = frameLoop(canvas, frame);

	return {
		/** @param {{ head: HTMLElement | null | undefined, mode: 'alert' | 'back', still: boolean }} next */
		update(next) {
			head = next.head;
			still = next.still;
			if (next.mode !== mode) {
				mode = next.mode;
				nextBeat();
				// Immobile, le trait ne se redessinerait jamais : il garderait la couleur de l'alerte.
				if (still) fill();
			}
		},
		destroy() {
			stop();
			observer.disconnect();
		}
	};
}
