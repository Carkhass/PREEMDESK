<script>
	import { percent, polylinePoints } from '#lib/format.js';
	import { glitchCard } from '#lib/fx/glitch.js';
	import { applyAppearance } from '#lib/theme/apply.js';
	import CardMenu from '#lib/ui/CardMenu.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import { findPeaks, peakLabels } from './peaks.js';

	/**
	 * @type {{
	 *   data: any,
	 *   status: 'ok' | 'warn' | 'down' | 'loading',
	 *   tabs?: import('svelte').Snippet,
	 *   options?: { range?: string }
	 * }}
	 */
	let { data, status, tabs, options = {} } = $props();

	/** Durées proposées, avec leur longueur en heures. */
	const RANGES = [
		{ id: '1h', label: '1 H', hours: 1 },
		{ id: '12h', label: '12 H', hours: 12 },
		{ id: '24h', label: '24 H', hours: 24 },
		{ id: '1w', label: '1 SEM', hours: 168 },
		{ id: '1m', label: '1 MOIS', hours: 720 },
		{ id: '1y', label: '1 AN', hours: 8760 }
	];
	const range = $derived(
		RANGES.find((r) => r.id === (data?.range ?? options.range ?? '24h')) ?? RANGES[2]
	);

	/** @param {number} hours */
	function ago(hours) {
		if (hours < 2) return `${Math.round(hours * 60)}m`;
		if (hours < 48) return `${Math.round(hours)}h`;
		if (hours < 1440) return `${Math.round(hours / 24)}j`;
		return `${Math.round(hours / 730)} mois`;
	}

	const axis = $derived([1, 0.75, 0.5, 0.25].map((part) => `-${ago(range.hours * part)}`));

	/**
	 * @param {MouseEvent} event
	 * @param {string} id
	 */
	async function choose(event, id) {
		const button = /** @type {HTMLElement} */ (event.currentTarget);
		const menu = /** @type {HTMLElement} */ (button.closest('[popover]'));
		const opener = document.querySelector(`[popovertarget="${menu.id}"]`);
		menu.hidePopover();
		await applyAppearance(undefined, 'trafficRange', id);
		glitchCard(opener);
	}

	const WIDTH = 470;
	const GRID = `M0 25H${WIDTH}M0 50H${WIDTH}M0 75H${WIDTH}M117 0V100M235 0V100M352 0V100`;

	const ram = $derived(data ? polylinePoints(data.ram, WIDTH) : '');
	const labels = $derived(
		data
			? peakLabels([
					{ values: data.io, color: 'var(--d3)' },
					{ values: data.cpu, color: 'var(--acc)' },
					{ values: data.ram, color: 'var(--sec)' }
				])
			: []
	);
	/** Point survolé. @type {number | null} */
	let hovered = $state(null);

	/** @param {PointerEvent} event */
	function onmove(event) {
		const box = /** @type {HTMLElement} */ (event.currentTarget).getBoundingClientRect();
		const position = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
		hovered = Math.round(position * (data.cpu.length - 1));
	}

	/**
	 * Au clavier, les flèches déplacent le même curseur que la souris.
	 * @param {KeyboardEvent} event
	 */
	function onkey(event) {
		const last = data.cpu.length - 1;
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

	/** @param {number | null | undefined} seconds */
	function clock(seconds) {
		if (typeof seconds !== 'number') return '—';
		const date = new Date(seconds * 1000);
		const time = date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
		const day = date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
		if (range.hours >= 8760) return day;
		if (range.hours > 24) return `${day} ${time}`;
		return date.getDate() === new Date().getDate() ? time : `hier ${time}`;
	}

	const reading = $derived.by(() => {
		if (hovered === null || !data || hovered >= data.cpu.length) return null;
		const x = (hovered / Math.max(1, data.cpu.length - 1)) * 100;
		return {
			x,
			time: clock(data.times?.[hovered]),
			cpu: percent(data.cpu[hovered]),
			ram: percent(data.ram[hovered]),
			io: percent(data.io[hovered])
		};
	});

	const topPeak = $derived.by(() => {
		if (!data) return null;
		const [peak] = findPeaks(data.io);
		if (!peak) return null;
		const position = (data.io.length - 1 - peak.index) / Math.max(1, data.io.length - 1);
		return { value: peak.value, when: ago(position * range.hours) };
	});
</script>

<Panel tag="CHARGE" {status} hasData={!!data} {tabs}>
	{#snippet tagAction()}
		<CardMenu id="traffic-range" label={range.label} title="Durée du graphique : {range.label}">
			{#each RANGES as option (option.id)}
				<button
					type="button"
					class="cw-card-action text-left"
					aria-pressed={option.id === range.id}
					onclick={(e) => choose(e, option.id)}>{option.label}</button
				>
			{/each}
		</CardMenu>
	{/snippet}

	{#snippet aside()}
		<span class="flex flex-wrap gap-x-3 font-mono text-[.72rem]">
			<span class="legend text-acc">cpu</span>
			<span class="legend text-sec">ram</span>
			<span class="legend text-pink">pression i/o</span>
		</span>
	{/snippet}

	<div class="chart">
		<svg viewBox="0 0 {WIDTH} 100" preserveAspectRatio="none" aria-hidden="true">
			<path d={GRID} stroke="var(--color-line-soft)" vector-effect="non-scaling-stroke" />
			<polygon points="0,100 {ram} {WIDTH},100" fill="var(--sec)" fill-opacity=".08" />
			<polyline
				points={ram}
				fill="none"
				stroke="var(--sec)"
				stroke-width="1.5"
				vector-effect="non-scaling-stroke"
			/>
			<polyline
				points={polylinePoints(data.cpu, WIDTH)}
				fill="none"
				stroke="var(--acc)"
				stroke-width="1.5"
				vector-effect="non-scaling-stroke"
			/>
			<polyline
				points={polylinePoints(data.io, WIDTH)}
				fill="none"
				stroke="var(--d3)"
				stroke-width="1.5"
				vector-effect="non-scaling-stroke"
			/>
		</svg>
		<div
			class="plot"
			role="slider"
			tabindex="0"
			aria-label="Lecture du graphique"
			aria-valuemin="0"
			aria-valuemax={data.cpu.length - 1}
			aria-valuenow={hovered ?? data.cpu.length - 1}
			aria-valuetext={reading
				? `${reading.time} : cpu ${reading.cpu}, ram ${reading.ram}, pression ${reading.io}`
				: 'Déplacer avec les flèches'}
			onpointermove={onmove}
			onpointerleave={() => (hovered = null)}
			onkeydown={onkey}
			onblur={() => (hovered = null)}
		>
			{#each labels as label (label.key)}
				<span class="dot" style="left:{label.x}%;top:{label.y}%;--c:{label.color}"></span>
				<span
					class="peak font-mono"
					style="left:{Math.min(97, Math.max(3, label.x))}%;top:{label.y}%;color:{label.color}"
					>{percent(label.value)}</span
				>
			{/each}
			{#if reading}
				<span class="cursor" style="left:{reading.x}%"></span>
				<span class="reading font-mono" class:flip={reading.x > 60} style="left:{reading.x}%">
					<span class="text-bright">{reading.time}</span>
					<span class="text-acc">cpu {reading.cpu}</span>
					<span class="text-sec">ram {reading.ram}</span>
					<span class="text-pink">i/o {reading.io}</span>
				</span>
			{/if}
		</div>
		<div class="playhead"></div>
		<div class="axis font-mono text-micro text-label">
			{#each axis as tick (tick)}<span>{tick}</span>{/each}
			<span class="text-acc">now</span>
		</div>
	</div>

	<div class="flex items-center justify-between gap-3 font-mono text-[.7rem] text-label">
		{#if topPeak}
			<span
				>pic i/o <span class="text-pink">{percent(topPeak.value)}</span>
				il y a {topPeak.when}</span
			>
		{:else}
			<span>aucun pic i/o</span>
		{/if}
		<span>{data.note}</span>
	</div>
</Panel>

<style>
	.legend {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
	}
	.legend::before {
		content: '';
		width: 0.9rem;
		height: 2px;
		background: currentColor;
	}
	.chart {
		position: relative;
		flex: 1;
		min-height: 4.6rem;
		container-type: size;
	}
	/* Empilé, le graphique ne reçoit pas de hauteur de sa colonne : il fixe la sienne. */
	@media (max-width: 1180px) {
		.chart {
			min-height: 11rem;
		}
	}
	/* Réserve en haut : même à 100 %, le pourcentage tient au-dessus de son sommet. */
	svg {
		position: absolute;
		inset: 1.3rem 0 1.4rem;
		width: 100%;
		height: calc(100% - 2.7rem);
	}
	.plot {
		position: absolute;
		inset: 1.3rem 0 1.4rem;
		z-index: 1;
		cursor: crosshair;
	}
	.cursor {
		position: absolute;
		inset: 0 auto 0 0;
		width: 1px;
		background: var(--color-bright);
		pointer-events: none;
	}
	/* Dans la réserve au-dessus du tracé : la lecture ne cache jamais la courbe. */
	.reading {
		position: absolute;
		top: -1.3rem;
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
	/* Le pourcentage reste accroché au-dessus de son sommet. */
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
	.playhead {
		position: absolute;
		top: 1.3rem;
		bottom: 1.4rem;
		left: 0;
		width: 2px;
		background: var(--acc);
		box-shadow: var(
			--no-glow,
			2px 0 calc(10px * var(--glow))
				color-mix(in srgb, var(--acc) min(100%, 100% * var(--glow)), transparent)
		);
		animation: playhead 14s linear infinite;
	}
	@keyframes playhead {
		to {
			transform: translateX(100cqw);
		}
	}
	.axis {
		position: absolute;
		inset: auto 0 0;
		display: flex;
		justify-content: space-between;
	}
</style>
