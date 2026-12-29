<script>
	import { untrack } from 'svelte';
	import { frameLoop, STILL_MS } from '#lib/fx/frame-loop.js';
	import { t } from '#lib/i18n/t.js';
	/**
	 * Le CPU en lignes de crête : une ligne par cœur, le temps de gauche à droite, les lignes de devant
	 * cachent celles de derrière. Un pic isolé : un cœur sature ; une chaîne de montagnes : tout travaille.
	 * Les lignes naissent des relevés reçus par la page, à droite, et glissent vers la gauche ; sans
	 * charge par cœur, une seule ligne, celle du total. Au chargement de la page, ou après un trou (onglet
	 * en veille), elles repartent des derniers relevés que le serveur a gardés (`history`).
	 * @type {{ value: number | null | undefined, cores?: number[] | null, history?: { at: number, loads: number[] }[] | null, source?: string }}
	 */
	let { value, cores = null, history = null, source = '' } = $props();

	const SAMPLES = 36;
	/** Au-delà, les cœurs voisins se partagent une ligne : on lit encore le relief. */
	const MAX_LINES = 16;
	const FRAME_MS = 66;
	const DEFAULT_STEP_MS = 5000;
	/** Au-delà de ce nombre de pas sans relevé, la page a manqué des relevés : elle reprend ceux du serveur. */
	const GAP_STEPS = 3;
	/** Le temps que met l'échelle à rejoindre un nouveau pas : le relief se resserre au lieu de sauter. */
	const ZOOM_MS = 1500;

	/** @type {HTMLCanvasElement | undefined} */
	let canvas = $state();

	/**
	 * Les charges de 0 à 1, une par ligne : moyenne des cœurs qui la partagent.
	 * @param {(number | null)[]} percents
	 */
	function grouped(percents) {
		const all = percents.map((v) => Math.min(1, Math.max(0, (v ?? 0) / 100)));
		const size = Math.ceil(all.length / MAX_LINES);
		return Array.from({ length: Math.ceil(all.length / size) }, (_, k) => {
			const group = all.slice(k * size, (k + 1) * size);
			return group.reduce((a, b) => a + b, 0) / group.length;
		});
	}

	const lines = $derived.by(() => {
		const all = cores?.length ? cores : [value ?? 0];
		const size = Math.ceil(all.length / MAX_LINES);
		return grouped(all).map((load, k) => ({
			// Sans charge par cœur, la seule ligne est le total : « c0 » ferait croire à un seul cœur.
			label: cores?.length ? `c${k * size}` : 'cpu',
			load
		}));
	});

	/**
	 * L'écart habituel entre deux relevés : la médiane, qu'un relevé en avance ou en retard ne déplace pas.
	 * @param {{ at: number }[]} list
	 */
	function stepOf(list) {
		if (list.length < 3) return DEFAULT_STEP_MS;
		const gaps = list
			.slice(1)
			.map((sample, i) => sample.at - list[i].at)
			.sort((a, b) => a - b);
		return gaps[Math.floor(gaps.length / 2)];
	}

	/** Les relevés reçus, du plus ancien au plus récent. @type {{ at: number, loads: number[] }[]} */
	let samples = [];
	let lastSource = '';
	/** @type {() => void} */
	let redraw = () => {};
	$effect(() => {
		const loads = lines.map((line) => line.load);
		// Autre source ou autre nombre de lignes : l'historique d'avant ne se lit plus.
		if (source !== lastSource) {
			lastSource = source;
			samples = [];
		}
		if (samples.length && samples[0].loads.length !== loads.length) samples = [];
		const at = performance.now();
		const kept = untrack(() => history);
		// Le dernier relevé gardé est celui qu'on reçoit : les autres se placent d'après leur écart avec lui.
		if (
			kept?.length &&
			(!samples.length || at - samples[samples.length - 1].at > stepOf(samples) * GAP_STEPS)
		) {
			const newest = kept[kept.length - 1].at;
			samples = kept
				.map((point) => ({ at: at - (newest - point.at), loads: grouped(point.loads) }))
				.filter((sample) => sample.loads.length === loads.length)
				.slice(-SAMPLES);
		}
		const previous = samples.at(-1);
		// Un relevé en avance (page rechargée, carte redemandée) remplace le dernier au lieu de serrer le relief.
		if (previous && at - previous.at < stepOf(samples) * 0.5)
			samples = [...samples.slice(0, -1), { at: previous.at, loads }];
		else samples = [...samples, { at, loads }].slice(-SAMPLES);
		redraw();
	});

	$effect(() => {
		if (!canvas) return;
		const context = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
		const style = getComputedStyle(canvas);
		// `style` suit la page : relue à chaque tracé, la couleur est celle du thème posé après coup, ou changé en direct.
		const accentNow = () => style.getPropertyValue('--acc').trim() || '#fcee0a';
		let accent = accentNow();
		const warn = style.getPropertyValue('--color-warn').trim() || '#ff9f1c';
		const label = style.getPropertyValue('--color-label').trim() || '#8a8a8a';
		const bright = style.getPropertyValue('--color-bright').trim() || '#e2e2e2';
		const font = style.getPropertyValue('--font-mono').trim() || 'monospace';
		const reduced = matchMedia('(prefers-reduced-motion: reduce)');
		const isStill = () => reduced.matches || !!canvas?.closest('.still, .light') || document.hidden;
		let width = 0;
		let height = 0;
		let last = 0;

		let pace = 0;
		let paced = 0;
		/**
		 * Le pas de l'échelle : l'écart habituel entre relevés, rejoint en douceur quand il change (relevés du
		 * fond toutes les 30 s, puis ceux de la page) ; figé, il saute.
		 * @param {number | null} now
		 */
		function paceAt(now) {
			const target = stepOf(samples);
			if (!pace || now === null) pace = target;
			else pace += (target - pace) * (1 - Math.exp(-(now - paced) / ZOOM_MS));
			if (now !== null) paced = now;
			return pace;
		}

		/** @param {number} seconds */
		const ago = (seconds) =>
			seconds >= 90 ? `−${Math.round(seconds / 60)} min` : `−${Math.round(seconds)} s`;

		/**
		 * Chaque relevé se place selon son heure : le relief glisse d'un pas régulier, qu'un relevé arrive
		 * en avance ou en retard. Sans heure (figé), les relevés se suivent pas à pas.
		 * @param {number | null} now
		 */
		function draw(now) {
			if (!width) return;
			accent = accentNow();
			context.clearRect(0, 0, width, height);
			const count = samples.at(-1)?.loads.length ?? 0;
			if (!count) return;
			context.font = `500 9px ${font}`;
			// La colonne de gauche : le nom de chaque cœur et sa charge du moment.
			const left = Math.ceil(context.measureText(`${lines.at(-1)?.label ?? 'c0'} 100%`).width) + 8;
			const skew = 2.5;
			const foot = 14;
			const peak = Math.min(40, height * 0.3);
			const gap = count > 1 ? (height - peak - foot - 4) / (count - 1) : 0;
			const span = width - left - 4 - (count - 1) * skew;
			const dx = span / (SAMPLES - 2);
			context.textBaseline = 'middle';
			const pace = paceAt(now);
			const latest = samples.at(-1)?.loads ?? [];
			const busiest = latest.indexOf(Math.max(...latest));
			/** @type {{ k: number, base: number, hot: boolean }[]} */
			const rows = [];
			for (let k = 0; k < count; k++) {
				const base = count > 1 ? peak + 2 + k * gap : height - foot - 4;
				const x0 = left + k * skew;
				// Le plus récent à droite ; ceux d'avant glissent vers la gauche.
				const points = samples.map((sample, i) => [
					x0 +
						// Figé, le dernier relevé se pose au bord droit ; en direct, il entre par là.
						(now === null
							? SAMPLES - 2 - (samples.length - 1 - i)
							: SAMPLES - 1 - (now - sample.at) / pace) *
							dx,
					base - Math.pow(sample.loads[k], 0.9) * peak
				]);
				const path = () => {
					context.beginPath();
					context.moveTo(points[0][0], points[0][1]);
					for (let i = 1; i < points.length - 1; i++) {
						context.quadraticCurveTo(
							points[i][0],
							points[i][1],
							(points[i][0] + points[i + 1][0]) / 2,
							(points[i][1] + points[i + 1][1]) / 2
						);
					}
					context.lineTo(points[points.length - 1][0], points[points.length - 1][1]);
				};
				context.save();
				context.beginPath();
				context.rect(x0, 0, span, height);
				context.clip();
				// La ligne de devant efface ce qui passe derrière elle.
				path();
				context.lineTo(points[points.length - 1][0], base + gap + 3);
				context.lineTo(points[0][0], base + gap + 3);
				context.closePath();
				context.globalCompositeOperation = 'destination-out';
				context.fill();
				context.globalCompositeOperation = 'source-over';
				const hot = (samples.at(-1)?.loads[k] ?? 0) >= 0.88;
				path();
				context.strokeStyle = hot ? warn : accent;
				context.globalAlpha = count > 1 ? 0.45 + (0.55 * k) / (count - 1) : 1;
				context.lineWidth = 1.4;
				context.stroke();
				// Un seul relevé : un point à sa hauteur, sans passé inventé.
				if (points.length === 1) {
					context.beginPath();
					context.arc(x0 + span - 2, points[0][1], 2, 0, 2 * Math.PI);
					context.fillStyle = context.strokeStyle;
					context.fill();
				}
				context.restore();
				context.globalAlpha = 1;
				rows.push({ k, base, hot });
			}
			// Quand les lignes se serrent, tous les noms ne tiennent pas : les cœurs qui saturent et le
			// plus chargé d'abord, puis ceux qui trouvent encore leur place.
			/** @type {number[]} */
			const placed = [];
			const first = (/** @type {{ k: number, hot: boolean }} */ row) =>
				row.hot || row.k === busiest ? 0 : 1;
			for (const row of [...rows].sort((a, b) => first(a) - first(b))) {
				if (placed.some((y) => Math.abs(y - row.base) < 10)) continue;
				placed.push(row.base);
				context.fillStyle = row.hot ? warn : row.k === busiest ? bright : label;
				context.fillText(lines[row.k]?.label ?? '', 2, row.base);
				const share = `${Math.round((latest[row.k] ?? 0) * 100)}%`;
				context.fillText(share, left - 6 - context.measureText(share).width, row.base);
			}
			context.fillStyle = label;
			context.textBaseline = 'alphabetic';
			// Le plus ancien relevé encore dans le cadre, d'après son heure : ceux du serveur sont plus espacés.
			const oldest =
				now === null
					? Math.min(samples.length - 1, SAMPLES - 2) * pace
					: Math.min(now - samples[0].at, (SAMPLES - 1) * pace);
			if (samples.length > 1) context.fillText(ago(oldest / 1000), left, height - 2);
			const nowLabel = t('maintenant');
			context.fillText(nowLabel, width - 4 - context.measureText(nowLabel).width, height - 2);
		}

		redraw = () => draw(isStill() ? null : performance.now());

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
			redraw();
		}

		/** @param {number} now */
		function frame(now) {
			// Figées, les lignes ne glissent pas : elles sautent d'un relevé au suivant.
			if (isStill() || samples.length < 2) {
				if (accentNow() !== accent) redraw();
				return STILL_MS;
			}
			if (now - last < FRAME_MS) return FRAME_MS - (now - last);
			last = now;
			draw(now);
		}

		const observer = new ResizeObserver(resize);
		observer.observe(canvas);
		const stop = frameLoop(canvas, frame);
		return () => {
			stop();
			observer.disconnect();
			redraw = () => {};
		};
	});
</script>

<div class="ridges" aria-hidden="true">
	<canvas bind:this={canvas}></canvas>
</div>

<style>
	.ridges {
		height: 100%;
		min-height: 4rem;
		overflow: hidden;
	}
	canvas {
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
