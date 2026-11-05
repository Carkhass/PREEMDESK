<script>
	import { THEMES, neonStops, retroCity, retroStars } from './themes.js';

	/** @type {{ theme: string, background: string, horizon: string, scanlines: number }} */
	let { theme, background, horizon, scanlines } = $props();

	const t = $derived(THEMES[theme] ?? THEMES.signature);
	const stops = $derived(neonStops(t));
	const r = $derived(t.retro);
	const stars = retroStars();
	const city = retroCity();

	const NEON_ROWS = [0, 6, 14, 25, 40, 60, 86];
	const NEON_RAYS = [-140, -90, -45, -10, 20, 50, 80, 110, 145, 190, 240];
	const RETRO_ROWS = 'M0 0H100M0 4H100M0 10H100M0 19H100M0 31H100M0 47H100M0 68H100M0 94H100';
	const RETRO_RAYS =
		'M50 0L-150 100M50 0L-100 100M50 0L-55 100M50 0L-18 100M50 0L15 100M50 0L50 100M50 0L85 100M50 0L118 100M50 0L155 100M50 0L200 100M50 0L250 100';
</script>

{#if background === 'crt'}
	<div class="layer" aria-hidden="true">
		<!-- La lueur grise d'un tube allumé, quel que soit le thème. -->
		<div
			class="layer"
			style="background:radial-gradient(ellipse 70% 60% at 50% 45%, #24262a, #000 72%)"
		></div>
		<div class="layer grille"></div>
		<div class="roll"></div>
		<div class="layer tube"></div>
	</div>
{:else if background === 'neon'}
	<div class="layer" aria-hidden="true">
		{#if t.sky}
			<div class="layer neon-sky"></div>
		{/if}
		<div
			class="layer"
			style="background:radial-gradient(ellipse 70% 45% at 50% 45%, color-mix(in srgb, {stops[1]} 16%, transparent), transparent 70%)"
		></div>
		<div class="neon-line" style="background:{stops[1]};box-shadow:0 0 18px 3px {stops[1]}"></div>
		<svg class="neon-grid" viewBox="0 0 100 100" preserveAspectRatio="none">
			<defs>
				<linearGradient
					id="neon-stroke"
					gradientUnits="userSpaceOnUse"
					x1="0"
					y1="0"
					x2="100"
					y2="0"
				>
					{#each stops as color, i (i)}
						<stop offset={i / 2} stop-color={color} stop-opacity={t.sky ? 0.9 : 0.75} />
					{/each}
				</linearGradient>
			</defs>
			<g stroke="url(#neon-stroke)" stroke-width="1" fill="none">
				{#each NEON_ROWS as y (y)}
					<path d="M0 {y}H100" vector-effect="non-scaling-stroke" />
				{/each}
				{#each NEON_RAYS as x (x)}
					<path d="M50 0L{x} 100" vector-effect="non-scaling-stroke" />
				{/each}
			</g>
		</svg>
	</div>
{:else if background === 'retro'}
	<div
		class="layer"
		aria-hidden="true"
		style="--glow:{r
			.sun[2]}88;background:linear-gradient(to bottom, #05010d 0%, {r.sky1} 40%, {r.sky2} 61.5%, #05010d 62%)"
	>
		<div class="stars" style="box-shadow:{stars}"></div>
		<div class="sun-wrap">
			<div
				class="sun"
				style="background:linear-gradient(to bottom, {r.sun[0]}, {r.sun[1]} 55%, {r.sun[2]})"
			></div>
		</div>
		{#if horizon === 'mountains'}
			<svg class="skyline" viewBox="0 0 1000 160" preserveAspectRatio="none">
				<polygon
					points="0,160 0,92 60,40 120,86 170,52 230,108 300,58 360,118 420,152 580,152 640,114 700,58 760,98 820,42 880,84 940,28 1000,66 1000,160"
					fill="#0a0219"
					stroke={r.grid}
					stroke-width="1.5"
					vector-effect="non-scaling-stroke"
				/>
				<path
					d="M60 40L20 160M60 40L95 160M120 86L140 160M170 52L150 160M170 52L205 160M230 108L250 160M300 58L270 160M300 58L335 160M360 118L380 160M0 120L60 98L120 118L170 104L230 130L300 112L360 138L420 158M640 114L620 160M700 58L670 160M700 58L735 160M760 98L780 160M820 42L790 160M820 42L860 160M880 84L900 160M940 28L915 160M940 28L975 160M580 158L640 138L700 112L760 128L820 104L880 120L940 98L1000 116"
					fill="none"
					stroke={r.grid}
					stroke-opacity=".55"
					stroke-width="1"
					vector-effect="non-scaling-stroke"
				/>
			</svg>
		{:else}
			<svg class="skyline" viewBox="0 0 1000 160" preserveAspectRatio="none">
				{#each city as b (b.x)}
					<rect
						x={b.x}
						y={b.y}
						width={b.w}
						height={b.h}
						fill="#0a0219"
						stroke={r.grid}
						stroke-opacity=".6"
						stroke-width="1"
						vector-effect="non-scaling-stroke"
					/>
				{/each}
			</svg>
		{/if}
		<div class="ground"></div>
		<svg class="ground-grid" viewBox="0 0 100 100" preserveAspectRatio="none">
			<g stroke={r.grid} stroke-width="1" fill="none" stroke-opacity=".8">
				<path d={RETRO_ROWS} vector-effect="non-scaling-stroke" />
				<path d={RETRO_RAYS} vector-effect="non-scaling-stroke" />
			</g>
		</svg>
		<div class="horizon" style="background:{r.grid};box-shadow:0 0 16px 4px {r.grid}"></div>
	</div>
{/if}

{#if scanlines > 0}
	<div class="scan" aria-hidden="true" style="--scan:{(scanlines / 100) * 0.55}"></div>
{/if}

<style>
	.layer {
		position: fixed;
		inset: 0;
		z-index: 0;
		pointer-events: none;
		overflow: hidden;
	}
	/* Tube cathodique : phosphores verticaux. Les lignes horizontales restent aux scanlines. */
	.grille {
		background-image: repeating-linear-gradient(
			90deg,
			rgba(255, 60, 60, 0.07) 0 1px,
			rgba(60, 255, 120, 0.07) 1px 2px,
			rgba(70, 110, 255, 0.07) 2px 3px
		);
		mask-image: radial-gradient(ellipse at center, #000 30%, transparent 85%);
	}
	.tube {
		box-shadow: inset 0 0 14vmin 3vmin #000;
	}
	.roll {
		position: absolute;
		inset: 0 0 auto;
		height: 6rem;
		background: linear-gradient(transparent, rgba(255, 255, 255, 0.035), transparent);
		animation: roll 7s linear infinite;
	}
	@keyframes roll {
		from {
			transform: translateY(-20vh);
		}
		to {
			transform: translateY(120vh);
		}
	}
	.neon-sky {
		background: linear-gradient(
			to top,
			rgba(59, 8, 85, 0.35),
			rgba(133, 36, 103, 0.18) 30%,
			rgba(238, 34, 125, 0.08) 48%,
			transparent 65%
		);
	}
	.neon-line {
		position: absolute;
		inset: auto 0 55vh;
		height: 1px;
		opacity: 0.7;
	}
	.neon-grid {
		position: absolute;
		inset: auto 0 0;
		width: 100%;
		height: 55vh;
		mask-image: linear-gradient(to top, #000, transparent);
	}
	.stars {
		position: absolute;
		top: 0;
		left: 0;
		width: 2px;
		height: 2px;
		border-radius: 50%;
		animation: twinkle 4s ease-in-out infinite;
	}
	@keyframes twinkle {
		50% {
			opacity: 0.45;
		}
	}
	.sun-wrap {
		position: absolute;
		top: 62%;
		left: 50%;
		width: 46vh;
		height: 46vh;
		border-radius: 50%;
		transform: translate(-50%, -72%);
		box-shadow:
			0 0 9vh var(--glow),
			0 0 2vh var(--glow);
	}
	.sun {
		width: 100%;
		height: 100%;
		border-radius: 50%;
		mask-image:
			linear-gradient(to bottom, #000 48%, transparent 48%),
			repeating-linear-gradient(to bottom, #000 0 1.6vh, transparent 1.6vh 2.4vh);
		mask-composite: add;
	}
	.skyline {
		position: absolute;
		top: calc(62% - 18vh);
		left: 0;
		width: 100%;
		height: 18vh;
	}
	.ground {
		position: absolute;
		inset: 62% 0 0;
		background: linear-gradient(to bottom, #12021f, #000 80%);
	}
	.ground-grid {
		position: absolute;
		top: 62%;
		left: 0;
		width: 100%;
		height: 38%;
	}
	.horizon {
		position: absolute;
		inset: 62% 0 auto;
		height: 2px;
	}
	.scan {
		position: fixed;
		inset: 0;
		z-index: 50;
		pointer-events: none;
		background: repeating-linear-gradient(
			0deg,
			rgba(0, 0, 0, var(--scan)) 0 1px,
			rgba(255, 255, 255, calc(var(--scan) / 6)) 1px 2px,
			transparent 2px 4px
		);
	}
</style>
