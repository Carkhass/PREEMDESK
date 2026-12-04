<script>
	import { heartbeat } from '#lib/fx/ecg.js';
	import { frameLoop, STILL_MS } from '#lib/fx/frame-loop.js';
	import { REST_BPM } from '#lib/widgets/node/views.js';

	/**
	 * Un ou plusieurs électrocardiogrammes, l'un sous l'autre, dans un seul canvas : une même tête balaie
	 * tous les tracés, qui s'estompent derrière elle (`Beat`, en plusieurs dérivations). Plat et rouge : tombé ;
	 * irrégulier et orange : il souffre. Un tracé qui revient à la vie a un sursaut. Sans animation, il reste
	 * figé, redessiné quand un état change.
	 * @type {{ leads: import('#lib/widgets/biomonitor.js').Lead[] }}
	 */
	let { leads } = $props();

	/** Le pas du balayage et de l'image : assez lents pour un tracé allumé en permanence. */
	const PX_PER_SECOND = 95;
	const STEP_PX = 2;
	const ERASE_PX = 22;
	const PERSISTENCE_S = 4;
	const FRAME_MS = 33;
	/** Les sommets du battement (`heartbeat`) : creux Q, pic R, creux S. */
	const PEAKS = [0.39, 0.42, 0.45];
	const JOLTS = 3;
	const TOKENS = {
		ok: '--color-green',
		warn: '--color-warn',
		down: '--color-red',
		quiet: '--color-label'
	};

	/** @type {HTMLCanvasElement | undefined} */
	let canvas = $state();

	$effect(() => {
		if (!canvas) return;
		const node = canvas;
		const context = /** @type {CanvasRenderingContext2D} */ (node.getContext('2d'));
		const style = getComputedStyle(node);
		const colors = Object.fromEntries(
			Object.entries(TOKENS).map(([state, token]) => [state, style.getPropertyValue(token).trim()])
		);
		const reduced = matchMedia('(prefers-reduced-motion: reduce)');
		const isStill = () => reduced.matches || !!node.closest('.still, .light');

		/** @typedef {{ phase: number, beatPx: number, height: number, previous: number[] | null, state: string, jolts: number }} Trace */
		/** @type {Map<string, Trace>} */
		const traces = new Map();
		let width = 0;
		let height = 0;
		let x = 0;
		let last = performance.now();
		let drawn = '';

		/** @param {Trace} trace @param {import('#lib/widgets/biomonitor.js').Lead} lead */
		function nextBeat(trace, lead) {
			// Le retour à la vie : quelques battements pleins, puis le rythme normal.
			if (trace.state === 'down' && lead.state !== 'down') trace.jolts = JOLTS;
			trace.state = lead.state;
			const flat = lead.state === 'down' || lead.state === 'quiet';
			const uneven = lead.state === 'warn' ? 0.7 : flat ? 0.3 : 0;
			const bpm = flat ? 70 : (lead.bpm ?? REST_BPM);
			trace.beatPx = ((PX_PER_SECOND * 60) / bpm) * (1 + (Math.random() - 0.5) * uneven);
			trace.height =
				lead.state === 'quiet'
					? 0
					: flat
						? 0.05 + Math.random() * 0.05
						: trace.jolts-- > 0
							? 1
							: lead.state === 'warn'
								? 0.5 + Math.random() * 0.4
								: 0.8;
		}

		/** @param {Trace} trace @param {number[][]} points */
		function stroke(trace, points) {
			if (points.length < 2) return;
			context.beginPath();
			points.forEach(([px, py], i) => (i ? context.lineTo(px, py) : context.moveTo(px, py)));
			context.strokeStyle = colors[trace.state];
			context.globalAlpha = 0.25;
			context.lineWidth = 5;
			context.stroke();
			context.globalAlpha = 1;
			context.lineWidth = 1.75;
			context.stroke();
		}

		/** @param {number} seconds */
		function advance(seconds) {
			if (!width) return;
			context.globalCompositeOperation = 'destination-out';
			context.fillStyle = `rgba(0,0,0,${1 - Math.exp(-seconds / PERSISTENCE_S)})`;
			context.fillRect(0, 0, width, height);
			context.globalCompositeOperation = 'source-over';
			const steps = Math.max(1, Math.round((seconds * PX_PER_SECOND) / STEP_PX));
			const row = height / leads.length;
			// La bande à effacer devant la tête, avec son passage au bord droit.
			const to = x + steps * STEP_PX;
			context.clearRect(x + 1, 0, to - x + ERASE_PX, height);
			if (to + ERASE_PX > width) context.clearRect(0, 0, to + ERASE_PX - width, height);
			leads.forEach((lead, i) => {
				let trace = traces.get(lead.name);
				if (!trace) {
					trace = {
						phase: i * 0.23,
						beatPx: 1,
						height: 0,
						previous: null,
						state: lead.state,
						jolts: 0
					};
					traces.set(lead.name, trace);
					nextBeat(trace, lead);
				}
				// Une panne n'attend pas la fin du battement.
				if (trace.state !== lead.state) nextBeat(trace, lead);
				const base = row * i + row * 0.72;
				const top = row * 0.62;
				const heightOf = (/** @type {number} */ phase) =>
					base - heartbeat(phase) * /** @type {Trace} */ (trace).height * top;
				let points = trace.previous ? [trace.previous] : [];
				let at = x;
				for (let step = 0; step < steps; step++) {
					at += STEP_PX;
					if (at > width) {
						stroke(trace, points);
						points = [];
						at -= width;
					}
					const from = trace.phase;
					trace.phase += STEP_PX / trace.beatPx;
					for (const key of PEAKS) {
						if (from < key && key <= trace.phase) {
							points.push([
								Math.max(0, at - STEP_PX + ((key - from) / (trace.phase - from)) * STEP_PX),
								heightOf(key)
							]);
						}
					}
					if (trace.phase >= 1) {
						trace.phase %= 1;
						nextBeat(trace, lead);
					}
					points.push([at, heightOf(trace.phase) + (Math.random() - 0.5) * 0.6]);
				}
				stroke(trace, points);
				trace.previous = points.at(-1) ?? trace.previous;
			});
			x = to > width ? to - width : to;
		}

		/** Toute la largeur d'un coup : à l'ouverture, au redimensionnement, et sans animation. */
		function fill() {
			context.clearRect(0, 0, width, height);
			x = 0;
			// Redessiné d'un coup : le sursaut d'un tracé qui revient reste à jouer, en direct.
			const revived = leads.filter(
				({ name, state }) => state !== 'down' && traces.get(name)?.state === 'down'
			);
			for (const [name, trace] of traces) {
				if (leads.some((lead) => lead.name === name)) trace.previous = null;
				else traces.delete(name);
			}
			advance((width / PX_PER_SECOND) * 0.94);
			for (const { name } of revived) {
				const trace = traces.get(name);
				if (trace) trace.jolts = JOLTS;
			}
		}

		let scale = 0;
		function resize() {
			const ratio = Math.min(devicePixelRatio || 1, 2);
			const w = node.clientWidth;
			const h = node.clientHeight;
			if (!w || !h) return;
			// Seule la largeur bouge (un texte voisin a changé) : le tracé garde ce qu'il a dessiné et continue.
			let kept = null;
			if (width && h === height && ratio === scale && !isStill()) {
				kept = document.createElement('canvas');
				kept.width = node.width;
				kept.height = node.height;
				/** @type {CanvasRenderingContext2D} */ (kept.getContext('2d')).drawImage(node, 0, 0);
			}
			width = w;
			height = h;
			scale = ratio;
			node.width = Math.round(width * ratio);
			node.height = Math.round(height * ratio);
			context.setTransform(ratio, 0, 0, ratio, 0, 0);
			context.lineJoin = 'round';
			if (!kept) return fill();
			context.drawImage(kept, 0, 0, kept.width / ratio, kept.height / ratio);
			if (x > width) {
				x = 0;
				for (const trace of traces.values()) trace.previous = null;
			}
		}

		/** Ce qui redessine tout : les tracés et leur place ; figé, leur état aussi. @param {boolean} still */
		const signature = (still) =>
			leads.map((lead) => (still ? `${lead.name}:${lead.state}` : lead.name)).join('|') + still;

		/** @param {number} now */
		function frame(now) {
			const still = isStill();
			const next = signature(still);
			if (next !== drawn) {
				drawn = next;
				fill();
			}
			if (still) {
				last = now;
				return STILL_MS;
			}
			if (now - last < FRAME_MS) return FRAME_MS - (now - last);
			const seconds = Math.min((now - last) / 1000, 0.25);
			last = now;
			advance(seconds);
			return FRAME_MS;
		}

		const observer = new ResizeObserver(resize);
		observer.observe(node);
		const stop = frameLoop(node, frame);
		return () => {
			stop();
			observer.disconnect();
		};
	});
</script>

<canvas bind:this={canvas} aria-hidden="true"></canvas>

<style>
	canvas {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}
</style>
