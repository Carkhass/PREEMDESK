<script>
	import { curvePath, gapLines, percent } from '#lib/format.js';
	import { keyframesStyle, motionKeyframes } from '#lib/fx/path-motion.js';
	import { t } from '#lib/i18n/t.js';
	import { findPeaks, peakLabels } from './peaks.js';
	import { axisTicks, clock } from './time.js';

	/**
	 * Les courbes d'une machine : CPU, RAM et pression i/o, avec la lecture au survol ou au clavier.
	 * En grand (une seule machine), les sommets portent leur pourcentage, une comète visite chaque
	 * courbe et l'axe du temps suit ; en ligne (`compact`), le graphique se contente des courbes.
	 * @type {{
	 *   machine: { cpu: (number | null)[], ram: (number | null)[], io: (number | null)[] | null, times?: (number | null)[] },
	 *   range: import('./time.js').Range,
	 *   label: string,
	 *   compact?: boolean
	 * }}
	 */
	let { machine, range, label, compact = false } = $props();

	const WIDTH = 470;
	const GRID = `M0 25H${WIDTH}M0 50H${WIDTH}M0 75H${WIDTH}M117 0V100M235 0V100M352 0V100`;

	// Un relevé manquant (machine éteinte, historique encore court) laisse un trou, pas une chute à zéro.
	const ram = $derived(gapLines(machine.ram, WIDTH));
	const cpu = $derived(gapLines(machine.cpu, WIDTH));
	const io = $derived(machine.io ? gapLines(machine.io, WIDTH) : null);
	const labels = $derived(
		compact
			? []
			: peakLabels([
					...(machine.io ? [{ values: machine.io, color: 'var(--d3)' }] : []),
					{ values: machine.cpu, color: 'var(--acc)' },
					{ values: machine.ram, color: 'var(--sec)' }
				])
	);
	/** Point survolé. @type {number | null} */
	let hovered = $state(null);

	/** Tout en haut du graphique, le pourcentage passe sous son sommet : il n'y a plus de place au-dessus. */
	const PEAK_BELOW_Y = 18;

	/*
	 * Une comète visite chaque courbe à tour de rôle : un bout de la courbe s'allume et glisse, effilé en
	 * trois traits, derrière une bille. Elle épouse chaque virage ; Firefox redessine ces traits à chaque image.
	 */
	/**
	 * Les traits avancent par pas, 30 fois par seconde à vitesse normale : à chaque image d'un écran à 165 Hz,
	 * Firefox y passait 70 % d'un cœur (30 nov. 2026). La bille, elle, reste fluide.
	 */
	const COMET_TAIL_FPS = 30;
	/** Longueur de chaque trait, sur une courbe ramenée à 1000, avec son épaisseur et son opacité. */
	const COMET_TAIL = [
		{ length: 110, width: 5, color: 'var(--c)', opacity: 0.2 },
		{ length: 60, width: 2.5, color: 'color-mix(in srgb, var(--c) 40%, #fff)', opacity: 0.65 },
		{ length: 24, width: 1.8, color: '#fff', opacity: 1 }
	];
	/** Le passage d'une courbe, pause comprise : puis la comète passe à la suivante. */
	const COMET_TURN_S = 11;
	/** Part du passage où la comète traverse sa courbe. Même valeur que @keyframes comet-fade. */
	const COMET_TRAVEL = 80;
	/**
	 * Une seule comète existe à la fois, et aucune hors de l'écran : chacune de ses animations, même
	 * invisible, ferait recalculer chaque image (audit du 18 nov. : 72 animations pour une comète vue).
	 */
	let turn = $state(0);
	let visible = $state(true);
	/** @type {HTMLElement | undefined} */
	let root = $state();
	$effect(() => {
		if (!root || compact) return;
		const observer = new IntersectionObserver(([entry]) => (visible = entry.isIntersecting));
		observer.observe(root);
		return () => observer.disconnect();
	});
	/** @param {AnimationEvent} event La fin de la tête de la comète : la courbe suivante prend la main. */
	function nextTurn(event) {
		if (event.animationName.endsWith('comet-fade')) turn += 1;
	}
	const uid = $props.id();
	/** @type {HTMLElement | undefined} */
	let plot = $state();
	let plotSize = $state({ width: 0, height: 0 });
	$effect(() => {
		if (!plot || compact) return;
		const element = plot;
		const observer = new ResizeObserver(() => {
			plotSize = { width: element.clientWidth, height: element.clientHeight };
		});
		observer.observe(element);
		return () => observer.disconnect();
	});
	const comets = $derived(
		compact
			? []
			: [
					{ key: 'cpu', color: 'var(--acc)', values: machine.cpu },
					{ key: 'ram', color: 'var(--sec)', values: machine.ram },
					...(machine.io ? [{ key: 'io', color: 'var(--d3)', values: machine.io }] : [])
				].map((curve) => ({
					...curve,
					path: curvePath(curve.values, plotSize.width, plotSize.height),
					motion: `comet-${uid}-${curve.key}`
				}))
	);
	/** Une courbe sans tracé (pas encore de relevé) passe son tour. */
	const traced = $derived(comets.filter((comet) => comet.path));
	const cometStyle = $derived(
		keyframesStyle(comets.map((c) => motionKeyframes(c.motion, c.path, COMET_TRAVEL)))
	);

	/** @param {PointerEvent} event */
	function onmove(event) {
		const box = /** @type {HTMLElement} */ (event.currentTarget).getBoundingClientRect();
		const position = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
		hovered = Math.round(position * (machine.cpu.length - 1));
	}

	/**
	 * Au clavier, les flèches déplacent le même curseur que la souris.
	 * @param {KeyboardEvent} event
	 */
	function onkey(event) {
		const last = machine.cpu.length - 1;
		const current = hovered ?? last;
		/** @type {Record<string, number>} */
		const targets = {
			ArrowLeft: Math.max(0, current - 1),
			ArrowRight: Math.min(last, current + 1),
			Home: 0,
			End: last
		};
		if (!(event.key in targets)) return;
		event.preventDefault();
		hovered = targets[event.key];
	}

	const reading = $derived.by(() => {
		if (hovered === null || hovered >= machine.cpu.length) return null;
		const x = (hovered / Math.max(1, machine.cpu.length - 1)) * 100;
		return {
			x,
			time: clock(machine.times?.[hovered], range),
			cpu: percent(machine.cpu[hovered]),
			ram: percent(machine.ram[hovered]),
			io: machine.io ? percent(machine.io[hovered]) : '—'
		};
	});
</script>

<div class="chart" class:compact bind:this={root}>
	<svg viewBox="0 0 {WIDTH} 100" preserveAspectRatio="none" aria-hidden="true">
		<path d={GRID} stroke="var(--color-line-soft)" vector-effect="non-scaling-stroke" />
		<path d={ram.area} fill="var(--sec)" fill-opacity=".08" />
		<path
			d={ram.line}
			fill="none"
			stroke="var(--sec)"
			stroke-width="1.5"
			vector-effect="non-scaling-stroke"
		/>
		<path
			d={cpu.line}
			fill="none"
			stroke="var(--acc)"
			stroke-width="1.5"
			vector-effect="non-scaling-stroke"
		/>
		{#if io}
			<path
				d={io.line}
				fill="none"
				stroke="var(--d3)"
				stroke-width="1.5"
				vector-effect="non-scaling-stroke"
			/>
		{/if}
	</svg>
	{#if hovered === null && visible && traced.length}
		{@html cometStyle}
		{@const comet = traced[turn % traced.length]}
		{#key turn}
			<div
				class="comet"
				aria-hidden="true"
				style="--motion:{comet.motion};--c:{comet.color};--turn:calc({COMET_TURN_S}s * var(--comet-pace, 1));--tail-steps:{COMET_TURN_S *
					COMET_TAIL_FPS}"
			>
				<svg width={plotSize.width} height={plotSize.height}>
					{#each COMET_TAIL as tail (tail.length)}
						<path
							d={comet.path}
							pathLength="1000"
							stroke={tail.color}
							stroke-width={tail.width}
							stroke-opacity={tail.opacity}
							style="--d:{tail.length}"
						/>
					{/each}
				</svg>
				<span
					style="animation-duration:calc({COMET_TURN_S}s * var(--comet-pace, 1))"
					onanimationend={nextTurn}
				></span>
			</div>
		{/key}
	{/if}
	<div
		bind:this={plot}
		class="plot"
		role="slider"
		tabindex="0"
		aria-label={label}
		aria-valuemin="0"
		aria-valuemax={machine.cpu.length - 1}
		aria-valuenow={hovered ?? machine.cpu.length - 1}
		aria-valuetext={reading
			? t('{time} : cpu {cpu}, ram {ram}, pression {io}', {
					time: reading.time,
					cpu: reading.cpu,
					ram: reading.ram,
					io: reading.io
				})
			: t('Déplacer avec les flèches')}
		onpointermove={onmove}
		onpointerleave={() => (hovered = null)}
		onkeydown={onkey}
		onblur={() => (hovered = null)}
	>
		{#each labels as peak (peak.key)}
			<span class="dot" style="left:{peak.x}%;top:{peak.y}%;--c:{peak.color}"></span>
			<span
				class="peak font-mono"
				class:below={peak.y < PEAK_BELOW_Y}
				style="left:{Math.min(97, Math.max(3, peak.x))}%;top:{peak.y}%;color:{peak.color}"
				>{percent(peak.value)}</span
			>
		{/each}
		{#if reading}
			<span class="cursor" style="left:{reading.x}%"></span>
			<span class="reading font-mono" class:flip={reading.x > 60} style="left:{reading.x}%">
				<span class="text-bright">{reading.time}</span>
				<span class="text-acc">cpu {reading.cpu}</span>
				<span class="text-sec">ram {reading.ram}</span>
				<span class="io">i/o {reading.io}</span>
			</span>
		{/if}
	</div>
	{#if !compact}
		<div class="axis font-mono text-micro text-label">
			{#each axisTicks(range) as tick (tick)}<span>{tick}</span>{/each}
			<span class="text-acc">{t('maintenant')}</span>
		</div>
	{/if}
</div>

<style>
	.chart {
		--plot-top: 0.4rem;
		--plot-bottom: 1.4rem;
		position: relative;
		flex: 1;
		min-height: 4.6rem;
		container-type: size;
	}
	/* En ligne, sans axe ni pourcentages au-dessus : les courbes prennent toute la hauteur. */
	.chart.compact {
		--plot-top: 0.15rem;
		--plot-bottom: 0.15rem;
		min-height: 2.6rem;
	}
	/* Empilé, le graphique ne reçoit pas de hauteur de sa colonne : il fixe la sienne. */
	@media (max-width: 1180px) {
		.chart:not(.compact) {
			min-height: 11rem;
		}
		.chart.compact {
			min-height: 4rem;
		}
	}
	/* Le tracé va presque jusqu'en haut : les hauts pourcentages passent sous leur sommet. */
	svg {
		position: absolute;
		inset: var(--plot-top) 0 var(--plot-bottom);
		width: 100%;
		height: calc(100% - var(--plot-top) - var(--plot-bottom));
	}
	.plot {
		position: absolute;
		inset: var(--plot-top) 0 var(--plot-bottom);
		z-index: 1;
		cursor: crosshair;
	}
	.plot:focus-visible {
		outline: 1px solid var(--color-bright);
		outline-offset: 2px;
	}
	.cursor {
		position: absolute;
		inset: 0 auto 0 0;
		width: 1px;
		background: var(--color-bright);
		pointer-events: none;
	}
	/* Tout en haut du tracé, le temps de la lecture. */
	.reading {
		position: absolute;
		top: calc(-1 * var(--plot-top));
		z-index: 2;
		display: flex;
		gap: 0.6rem;
		padding: 0 0.35rem;
		border: 1px solid var(--color-line);
		background: #000;
		font-size: 0.68rem;
		line-height: 1.5;
		white-space: nowrap;
		pointer-events: none;
	}
	/* La pression i/o garde partout la couleur de sa courbe : la troisième du thème. */
	.io {
		color: var(--d3);
	}
	.reading.flip {
		transform: translateX(-100%);
	}
	.dot {
		position: absolute;
		pointer-events: none;
		width: 0.35rem;
		height: 0.35rem;
		background: var(--c);
		transform: translate(-50%, -50%);
	}
	/* Le pourcentage reste accroché à son sommet. */
	.peak {
		position: absolute;
		pointer-events: none;
		padding: 0 0.2rem;
		background: rgb(0 0 0 / 0.8);
		font-size: 0.68rem;
		font-weight: 700;
		line-height: 1.25;
		transform: translate(-50%, calc(-100% - 0.3rem));
	}
	.peak.below {
		transform: translate(-50%, 0.3rem);
	}
	.comet {
		/* none avec cometSpeed: off : rien ne tourne. */
		display: var(--comet-display, block);
		position: absolute;
		inset: var(--plot-top) 0 var(--plot-bottom);
		/* Au bout de la courbe, la bille déborde de la moitié de sa taille : la carte ferait défiler pour elle. */
		overflow-x: clip;
		pointer-events: none;
	}
	.comet svg {
		position: absolute;
		inset: 0;
		overflow: visible;
		opacity: 0;
		animation: comet-fade var(--turn) linear 1;
	}
	/* Chaque trait finit au même point que la bille : son début glisse de sa longueur à la fin de la courbe. */
	.comet path {
		fill: none;
		stroke-linecap: round;
		stroke-dasharray: calc(var(--d) * 1px) 2000px;
		animation: comet-tail var(--turn) steps(var(--tail-steps)) 1;
	}
	@keyframes comet-tail {
		0% {
			stroke-dashoffset: calc(var(--d) * 1px);
		}
		80%,
		100% {
			stroke-dashoffset: calc(var(--d) * 1px - 1000px);
		}
	}
	.comet span {
		position: absolute;
		top: 0;
		left: 0;
		width: 5px;
		height: 5px;
		border-radius: 50%;
		translate: -50% -50%;
		background: color-mix(in srgb, var(--c) 30%, #fff);
		box-shadow: var(
			--no-glow,
			0 0 calc(7px * var(--glow))
				color-mix(in srgb, var(--c) min(100%, 100% * var(--glow)), transparent)
		);
		opacity: 0;
		animation-name: var(--motion), comet-fade;
		animation-timing-function: linear;
		animation-iteration-count: 1;
	}
	/* Elle traverse sa courbe, marque une pause, et passe la main à la suivante. */
	@keyframes comet-fade {
		0% {
			opacity: 0;
		}
		3%,
		76.5% {
			opacity: 1;
		}
		80% {
			opacity: 0;
		}
		100% {
			opacity: 0;
		}
	}
	.axis {
		position: absolute;
		inset: auto 0 0;
		display: flex;
		justify-content: space-between;
	}
</style>
