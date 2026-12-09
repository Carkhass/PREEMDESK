<script>
	import { untrack } from 'svelte';
	import { t } from '#lib/i18n/t.js';

	/**
	 * La RAM en niveau : une ligne posée à la hauteur de ce qui est utilisé, sous le plafond de la
	 * machine, sur la dernière heure. Sans historique de la source (Unraid), la ligne se construit au fil
	 * des relevés de la page.
	 * @type {{ value: number | null | undefined, history?: (number | null)[], ceiling?: string }}
	 */
	let { value, history = [], ceiling = '' } = $props();

	const id = $props.id();
	const WIDTH = 200;
	const HEIGHT = 60;
	const TOP = 8;
	const MAX_POINTS = 72;

	/** Les relevés de cette page, quand la source n'a pas d'historique. @type {number[]} */
	let seen = $state([]);
	$effect(() => {
		if (history.length || typeof value !== 'number') return;
		const next = value;
		seen = untrack(() => [...seen, next].slice(-MAX_POINTS));
	});

	const points = $derived.by(() => {
		const series = (history.length ? [...history, value ?? null] : seen).slice(-MAX_POINTS);
		const known = series.filter((v) => typeof v === 'number');
		if (!known.length) return [];
		const step = WIDTH / Math.max(1, series.length - 1);
		return series.flatMap((v, i) =>
			typeof v === 'number'
				? [[i * step, HEIGHT - (Math.min(100, Math.max(0, v)) / 100) * (HEIGHT - TOP)]]
				: []
		);
	});
	const line = $derived(points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' '));
	const area = $derived(
		points.length ? `${points[0][0]},${HEIGHT} ${line} ${points.at(-1)?.[0]},${HEIGHT}` : ''
	);
	const end = $derived(points.at(-1));
	const hot = $derived((value ?? 0) >= 90);
</script>

<div class="level" style="--c:{hot ? 'var(--color-warn)' : 'var(--sec)'}" aria-hidden="true">
	<div class="plot">
		<svg viewBox="0 0 {WIDTH} {HEIGHT}" preserveAspectRatio="none">
			<defs>
				<pattern
					id="{id}-hatch"
					width="5"
					height="5"
					patternUnits="userSpaceOnUse"
					patternTransform="rotate(45)"
				>
					<line x1="0" y1="0" x2="0" y2="5" class="hatch" />
				</pattern>
			</defs>
			<line x1="0" y1={TOP} x2={WIDTH} y2={TOP} class="ceiling" />
			<line
				x1="0"
				y1={HEIGHT - (HEIGHT - TOP) / 2}
				x2={WIDTH}
				y2={HEIGHT - (HEIGHT - TOP) / 2}
				class="half"
			/>
			{#if points.length > 1}
				<polygon points={area} fill="url(#{id}-hatch)" />
				<polyline points={line} class="glow" />
				<polyline points={line} class="trace" />
			{/if}
		</svg>
		<!-- Hors du SVG étiré : le point reste rond et le texte droit, quelle que soit la largeur. -->
		{#if end}
			<i class="end" style="left:{(end[0] / WIDTH) * 100}%;top:{(end[1] / HEIGHT) * 100}%"></i>
		{/if}
		{#if ceiling}<span class="cap font-mono">{ceiling}</span>{/if}
	</div>
	<span class="axis font-mono"
		><span>{history.length ? '−1 h' : t('depuis l’ouverture')}</span><span>{t('maintenant')}</span
		></span
	>
</div>

<style>
	.level {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		height: 100%;
		min-height: 2.5rem;
	}
	.plot {
		position: relative;
		/* La place du point et de son halo, au bout de la ligne : la carte ne défile pas en largeur. */
		margin-right: 4px;
		flex: 1;
		min-height: 1.6rem;
	}
	svg {
		display: block;
		width: 100%;
		height: 100%;
		overflow: visible;
	}
	.ceiling,
	.half {
		stroke-width: 1;
		stroke-dasharray: 3 4;
		vector-effect: non-scaling-stroke;
	}
	.ceiling {
		stroke: var(--color-label);
	}
	.half {
		stroke: var(--color-line);
	}
	.hatch {
		stroke: var(--c);
		stroke-width: 1;
		opacity: 0.4;
	}
	.trace,
	.glow {
		fill: none;
		stroke: var(--c);
		vector-effect: non-scaling-stroke;
		stroke-linejoin: round;
	}
	.trace {
		stroke-width: 2;
	}
	.glow {
		stroke-width: 6;
		opacity: var(--no-glow, 0.25);
	}
	.end {
		position: absolute;
		width: 6px;
		height: 6px;
		margin: -3px 0 0 -3px;
		border-radius: 50%;
		background: var(--c);
		box-shadow: var(--no-glow, 0 0 8px var(--c));
	}
	.cap {
		position: absolute;
		top: -0.15rem;
		left: 0;
		font-size: 0.6rem;
		color: var(--color-label);
	}
	.axis {
		display: flex;
		justify-content: space-between;
		font-size: 0.6rem;
		color: var(--color-label);
	}
</style>
