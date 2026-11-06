<script>
	import { drawLogoScene } from './logo-scene.js';
	import { drawRetroScene } from './retro-scene.js';
	import SceneCanvas from './SceneCanvas.svelte';
	import { THEMES, neonStops } from './themes.js';
	import { isWallpaperName, wallpaperUrl } from './wallpaper.js';

	/** @type {{ theme: string, background: string, horizon: string, wallpaper?: string, scanlines: number }} */
	let { theme, background, horizon, wallpaper = '', scanlines } = $props();

	const t = $derived(THEMES[theme] ?? THEMES.signature);
	const stops = $derived(neonStops(t));
	const palette = $derived({ ...t.retro, acc: t.acc, sec: t.sec });

	/**
	 * Le dessin de chaque fond. Ses réglages sont lus ici, en créant la fonction, et non quand elle
	 * dessine : c'est ce qui la refait, et le fond avec, quand le thème ou l'horizon changent.
	 */
	const paintRetro = $derived.by(() => {
		const options = { palette, horizon };
		return (/** @type {HTMLCanvasElement} */ canvas, /** @type {number} */ logicalWidth) =>
			drawRetroScene(canvas, { ...options, logicalWidth });
	});
	const paintLogo = $derived.by(() => {
		const colors = {
			acc: t.acc,
			sec: t.sec,
			stops: t.stops,
			sky1: t.retro.sky1,
			sky2: t.retro.sky2
		};
		return async (/** @type {HTMLCanvasElement} */ canvas, /** @type {number} */ logicalWidth) => {
			// La devise est en JetBrains Mono : sans elle, le canvas prendrait une police de secours.
			await document.fonts?.load('22px "JetBrains Mono"').catch(() => {});
			drawLogoScene(canvas, { theme: colors, logicalWidth });
		};
	});

	const NEON_ROWS = [0, 6, 14, 25, 40, 60, 86];
	const NEON_RAYS = [-140, -90, -45, -10, 20, 50, 80, 110, 145, 190, 240];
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
	<div class="layer" aria-hidden="true">
		<SceneCanvas
			paint={paintRetro}
			base="linear-gradient(to bottom, #04010c, {palette.sky1} 26%, {palette.sky2} 50%, #05010d 60%)"
		/>
	</div>
{:else if background === 'logo'}
	<div class="layer" aria-hidden="true">
		<SceneCanvas paint={paintLogo} base="#05040b" />
	</div>
{:else if background === 'custom'}
	<!-- Image fixe, sans animation : elle couvre l'écran, rognée au besoin, centrée. -->
	<div
		class="layer wallpaper"
		aria-hidden="true"
		style:background-image={isWallpaperName(wallpaper) ? `url("${wallpaperUrl(wallpaper)}")` : null}
	></div>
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
	/*
	 * Fond personnel. Sur téléphone, la hauteur suit le plus grand viewport : la barre d'adresse qui
	 * se replie ne redimensionne pas l'image. Sans image, un noir bleuté.
	 */
	.wallpaper {
		bottom: auto;
		height: 100lvh;
		background: #05040b center / cover no-repeat;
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
