<script>
	import { getContext } from 'svelte';
	import { t } from '#lib/i18n/t.js';
	import { PLATEAU_GESTURE } from '#lib/ui/panel-context.js';
	import { layoutPlan, planModel } from './blueprint.js';
	import PlanDrawing from './PlanDrawing.svelte';

	/**
	 * La scène du Plan 2D : le plan complet en plein écran, sa version allégée dans la carte. Zoom à la molette, au
	 * pincement et aux boutons, déplacement à la souris ou au doigt.
	 * @type {{
	 *   data: any,
	 *   isolatedId?: string | null,
	 *   lockedId?: string | null,
	 *   showLan?: boolean,
	 *   onhover?: (id: string | null) => void,
	 *   onpick?: (id: string | null) => void,
	 *   onrelease?: () => void,
	 *   fullscreen?: boolean,
	 *   ontogglefullscreen?: (event?: MouseEvent) => void
	 * }}
	 */
	let {
		data,
		isolatedId = null,
		lockedId = null,
		showLan = $bindable(true),
		onhover,
		onpick,
		onrelease,
		fullscreen = false,
		ontogglefullscreen
	} = $props();

	const ZOOM_MIN = 0.7;
	const ZOOM_MAX = 4;
	/** Sous cette taille (px), les noms d'un petit écran ne se lisent plus : le plein écran s'ouvre déjà agrandi. */
	const READABLE_PX = 11;

	let width = $state(0);
	let height = $state(0);
	let toolsW = $state(0);
	let toolsH = $state(0);
	/** @type {import('#lib/ui/panel-context.js').PlateauGesture | undefined} */
	const gesture = getContext(PLATEAU_GESTURE);
	/** Ce que dessine le dernier plan. @type {{ data: any, width: number, height: number, showLan: boolean, lite: boolean, foot: number, tools: number } | null} */
	let drawn = null;
	// Une carte en main sur le plateau : le plan reste tel quel, et se refait au lâcher si quelque chose a changé.
	const wanted = $derived.by(() => {
		if (gesture?.held && drawn) return drawn;
		if (!(width > 0 && height > 0)) return null;
		const next = {
			data,
			width,
			height,
			showLan,
			lite: !fullscreen,
			foot: toolsH + 10,
			tools: toolsW + 14
		};
		const keys = /** @type {(keyof typeof next)[]} */ (Object.keys(next));
		return keys.every((key) => next[key] === drawn?.[key]) ? drawn : (drawn = next);
	});
	const plan = $derived(wanted && layoutPlan(wanted.data, wanted));
	/** Ce plan tenu s'étire d'un bloc, centré : redimensionner son SVG remettrait chaque texte en page à chaque case. */
	const stretch = $derived.by(() => {
		if (!gesture?.held || !wanted) return null;
		const k = Math.min(width / wanted.width, height / wanted.height);
		const x = (width - wanted.width * k) / 2;
		const y = (height - wanted.height * k) / 2;
		return {
			w: wanted.width,
			h: wanted.height,
			transform: `translate(${x}px, ${y}px) scale(${k})`
		};
	});
	const hasLan = $derived(planModel(data).hasLan);

	const home = $derived(
		plan && fullscreen && plan.namePx < READABLE_PX ? Math.min(3, 13 / plan.namePx) : 1
	);
	/** Le cadrage choisi à la main ; `null`, celui d'origine. @type {{ zoom: number, x: number, y: number } | null} */
	let view = $state(null);
	const at = $derived(view ?? { zoom: home, x: 0, y: 0 });
	let dragging = $state(false);

	/** @param {number} value @param {number} zoom @param {number} size */
	const clampPan = (value, zoom, size) => {
		// Une marge d'un quart de scène : on amène un bord vers le centre sans jamais perdre le plan.
		const slack = size / 4;
		const room = size * (1 - zoom);
		return Math.max(Math.min(0, room) - slack, Math.min(Math.max(0, room) + slack, value));
	};
	/** Zoome en gardant sous le pointeur ce qui y était. @param {number} next @param {number} [px] @param {number} [py] */
	function zoomTo(next, px = width / 2, py = height / 2) {
		const zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, next));
		const k = zoom / at.zoom;
		view = {
			zoom,
			x: clampPan(px - (px - at.x) * k, zoom, width),
			y: clampPan(py - (py - at.y) * k, zoom, height)
		};
	}
	const reset = () => (view = null);

	/** @type {HTMLElement | undefined} */
	let stage = $state();
	/** @param {{ clientX: number, clientY: number }} e */
	const inStage = (e) => {
		const box = /** @type {HTMLElement} */ (stage).getBoundingClientRect();
		return [e.clientX - box.left, e.clientY - box.top];
	};
	// Svelte pose `wheel` en passif : la page défilerait en même temps.
	$effect(() => {
		if (!stage) return;
		const element = stage;
		/** @param {WheelEvent} e */
		const onwheel = (e) => {
			e.preventDefault();
			const [x, y] = inStage(e);
			zoomTo(at.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), x, y);
		};
		element.addEventListener('wheel', onwheel, { passive: false });
		return () => element.removeEventListener('wheel', onwheel);
	});

	/** Les doigts posés, ou la souris. @type {Map<number, number[]>} */
	const pointers = new Map();
	/** Un glissé n'est pas un clic. */
	let moved = false;
	let travel = 0;
	/** @param {PointerEvent} e */
	function down(e) {
		// Un nouveau geste oublie le précédent, même sur un bouton : un glissé au doigt ne finit par aucun clic.
		if (e.isPrimary) {
			pointers.clear();
			moved = false;
			travel = 0;
		}
		if (e.button !== 0 || /** @type {Element} */ (e.target).closest('button')) return;
		pointers.set(e.pointerId, inStage(e));
	}
	/** @param {PointerEvent} e */
	function move(e) {
		const before = pointers.get(e.pointerId);
		if (!before) return;
		// Relâché dehors avant la capture : la scène n'a pas reçu le relâchement.
		if (!e.buttons) return up(e);
		const now = inStage(e);
		const other = [...pointers].find(([id]) => id !== e.pointerId)?.[1];
		travel += Math.hypot(now[0] - before[0], now[1] - before[1]);
		pointers.set(e.pointerId, now);
		if (!moved) {
			if (travel <= 4) return;
			moved = true;
			dragging = true;
			// À partir du glissé seulement : capturer dès l'appui volerait le clic au bloc visé.
			stage?.setPointerCapture(e.pointerId);
		}
		if (other) {
			const was = Math.hypot(before[0] - other[0], before[1] - other[1]);
			const is = Math.hypot(now[0] - other[0], now[1] - other[1]);
			if (was > 0) zoomTo((at.zoom * is) / was, (now[0] + other[0]) / 2, (now[1] + other[1]) / 2);
			return;
		}
		view = {
			zoom: at.zoom,
			x: clampPan(at.x + now[0] - before[0], at.zoom, width),
			y: clampPan(at.y + now[1] - before[1], at.zoom, height)
		};
	}
	/** @param {PointerEvent} e */
	function up(e) {
		pointers.delete(e.pointerId);
		if (!pointers.size) dragging = false;
	}
	/** @param {MouseEvent} e */
	function click(e) {
		// Le clic qui termine un glissé ne choisit ni ne relâche rien, ici comme dans la carte autour.
		if (moved && e.detail !== 0) {
			moved = false;
			e.stopPropagation();
			e.preventDefault();
		}
	}
	/** Au clavier, un bloc hors de la vue y revient. @param {FocusEvent} e */
	function focusin(e) {
		const target = /** @type {Element} */ (e.target);
		if (!target.matches('.bp-node:focus-visible') || !stage) return;
		// Le navigateur a pu faire défiler la scène pour montrer le bloc : c'est le cadrage qui s'en charge.
		stage.scrollTo(0, 0);
		const box = target.getBoundingClientRect();
		const [x, y] = inStage({ clientX: box.x, clientY: box.y });
		if (x >= 0 && y >= 0 && x + box.width <= width && y + box.height <= height) return;
		view = {
			zoom: at.zoom,
			x: clampPan(at.x + width / 2 - x - box.width / 2, at.zoom, width),
			y: clampPan(at.y + height / 2 - y - box.height / 2, at.zoom, height)
		};
	}
	const zoomed = $derived(Math.abs(at.zoom - home) > 0.01 || at.x !== 0 || at.y !== 0);
</script>

<!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
<div
	bind:this={stage}
	bind:clientWidth={width}
	bind:clientHeight={height}
	class="bp-stage"
	class:dragging
	class:free={fullscreen || zoomed}
	onpointerdown={down}
	onpointermove={move}
	onpointerup={up}
	onpointercancel={up}
	onpointerleave={() => onhover?.(null)}
	onclickcapture={click}
	onclick={(e) => {
		if (!(/** @type {Element} */ (e.target).closest('button, .bp-node'))) onrelease?.();
	}}
	onfocusin={focusin}
>
	{#if plan}
		<div
			class="bp-canvas"
			style:width={stretch && `${stretch.w}px`}
			style:height={stretch && `${stretch.h}px`}
			style:transform="{stretch?.transform ?? ''} translate({at.x}px, {at.y}px) scale({at.zoom})"
		>
			<PlanDrawing {plan} focusId={lockedId ?? isolatedId} {lockedId} {onhover} {onpick} />
		</div>
	{/if}
	<div class="bp-controls font-mono" bind:clientWidth={toolsW} bind:clientHeight={toolsH}>
		{#if hasLan}
			<button
				type="button"
				class="bp-btn"
				class:active={showLan}
				aria-pressed={showLan}
				title={t('Afficher les appareils du réseau local (LAN)')}
				onclick={() => (showLan = !showLan)}>+ LAN</button
			>
		{/if}
		<button
			type="button"
			class="bp-btn"
			disabled={at.zoom <= ZOOM_MIN}
			title={t('Zoom arrière')}
			aria-label={t('Zoom arrière')}
			onclick={() => zoomTo(at.zoom / 1.25)}>−</button
		>
		{#if zoomed}
			<button
				type="button"
				class="bp-btn"
				title={t('Réinitialiser le zoom')}
				aria-label={t('Réinitialiser le zoom')}
				onclick={reset}>{Math.round((at.zoom / home) * 100)}%</button
			>
		{/if}
		<button
			type="button"
			class="bp-btn"
			disabled={at.zoom >= ZOOM_MAX}
			title={t('Zoom avant')}
			aria-label={t('Zoom avant')}
			onclick={() => zoomTo(at.zoom * 1.25)}>+</button
		>
		<button
			type="button"
			class="bp-btn"
			aria-pressed={fullscreen}
			title={fullscreen ? t('Fermer (Échap)') : t('Ouvrir en plein écran')}
			aria-label={fullscreen ? t('Fermer (Échap)') : t('Ouvrir la topologie en plein écran')}
			onclick={(e) => ontogglefullscreen?.(e)}
		>
			<svg viewBox="0 0 24 24" aria-hidden="true">
				<path
					d={fullscreen
						? 'M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3'
						: 'M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3'}
				/>
			</svg>
		</button>
	</div>
</div>

<style>
	.bp-stage {
		position: relative;
		flex: 1;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
		background: #040508;
		/* Au doigt, la page défile encore tant que le plan tient entier dans la carte. */
		touch-action: pan-y;
	}
	.bp-stage.free {
		cursor: grab;
		touch-action: none;
	}
	.bp-stage.dragging {
		cursor: grabbing;
	}
	.bp-canvas {
		position: absolute;
		inset: 0;
		transform-origin: 0 0;
	}
	.bp-controls {
		position: absolute;
		right: 0.55rem;
		bottom: 0.3rem;
		z-index: 3;
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
	}
	.bp-btn {
		min-width: 1.7rem;
		min-height: 1.55rem;
		display: grid;
		place-items: center;
		padding: 0 0.45rem;
		border: 1px solid var(--color-line);
		background: #040508;
		color: var(--color-ink);
		font: inherit;
		font-size: 0.75rem;
		letter-spacing: 0.06em;
		cursor: pointer;
	}
	@media (pointer: coarse) {
		.bp-btn {
			min-width: 44px;
			min-height: 44px;
		}
	}
	.bp-btn svg {
		width: 0.95rem;
		height: 0.95rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.8;
	}
	.bp-btn:hover:not(:disabled),
	.bp-btn:focus-visible,
	.bp-btn.active {
		border-color: var(--acc);
		color: var(--acc);
	}
	.bp-btn:disabled {
		opacity: 0.4;
		cursor: default;
	}
</style>
