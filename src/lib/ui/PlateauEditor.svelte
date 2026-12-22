<script>
	import { t } from '#lib/i18n/t.js';
	import { onMount } from 'svelte';

	const PADDING_PX = 5;

	/**
	 * Commandes d'une carte du plateau en mode édition. Elles la recouvrent : on l'attrape partout hors
	 * de ses boutons pour la déplacer ; chacun de ses quatre bords et de ses quatre coins se tire. Au clavier, sur la poignée :
	 * les flèches la déplacent, Maj + flèches tirent les bords droit et bas, Alt + Maj + flèches les bords
	 * gauche et haut, L la verrouille ou la libère, Suppr la retire. Verrouillée, elle ne se déplace ni ne
	 * se tire : seuls son cadenas et son X répondent.
	 * @type {{
	 *   title: string,
	 *   index: number,
	 *   w: number,
	 *   h: number,
	 *   ondrag: (event: PointerEvent) => void,
	 *   onedge: (event: PointerEvent, edges: ('left' | 'right' | 'top' | 'bottom')[]) => void,
	 *   onmove: (dx: number, dy: number) => void,
	 *   onresize: (edge: 'left' | 'right' | 'top' | 'bottom', delta: number) => void,
	 *   onremove: () => void,
	 *   locked?: boolean,
	 *   onlock: () => void,
	 *   ontabs?: (event: MouseEvent) => void
	 * }}
	 */
	let {
		title,
		index,
		w,
		h,
		ondrag,
		onedge,
		onmove,
		onresize,
		onremove,
		locked = false,
		onlock,
		ontabs
	} = $props();

	/** @type {HTMLElement | undefined} */
	let editor = $state();
	/** L'étiquette de la carte, reprise à sa place : c'est elle qu'on attrape. */
	let tag = $state({ text: '', style: '' });

	onMount(() => {
		const real = editor?.closest('[data-slot]')?.querySelector('h2.cw-tag');
		if (!real || !editor) return;
		const from = real.getBoundingClientRect();
		const to = editor.getBoundingClientRect();
		const scale = to.width / editor.offsetWidth || 1;
		const red = getComputedStyle(real).getPropertyValue('--color-red');
		const own = getComputedStyle(real).getPropertyValue('--tag-bg');
		const background = own === red ? '' : own;
		tag = {
			text: real.textContent?.trim() ?? '',
			style: [
				`margin-left:${(from.left - to.left) / scale - PADDING_PX}px`,
				// L'éditeur rogne ce qui sort de la carte : pour un titre posé sur le trait, la poignée reste dedans.
				`margin-top:${Math.max(-PADDING_PX, (from.top - to.top) / scale - PADDING_PX)}px`,
				background ? `--tag-bg:${background}` : ''
			].join(';')
		};
	});

	/** @type {('left' | 'right' | 'top' | 'bottom')[]} */
	const EDGES = ['left', 'right', 'top', 'bottom'];

	/** Un coin tire deux bords à la fois : la largeur et la hauteur. @type {['left' | 'right', 'top' | 'bottom'][]} */
	const CORNERS = [
		['left', 'top'],
		['right', 'top'],
		['left', 'bottom'],
		['right', 'bottom']
	];

	/** @type {Record<string, [number, number]>} */
	const ARROWS = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };

	/** @param {KeyboardEvent} event */
	function onkeydown(event) {
		if (event.key === 'Delete') {
			event.preventDefault();
			onremove();
			return;
		}
		if (event.key === 'l' || event.key === 'L') {
			event.preventDefault();
			onlock();
			return;
		}
		const arrow = ARROWS[event.key];
		if (!arrow || locked) return;
		event.preventDefault();
		const [dx, dy] = arrow;
		if (!event.shiftKey) {
			onmove(dx, dy);
			return;
		}
		// Maj : bord droit ou bas, qui grandit vers la droite et le bas. Alt + Maj : bord gauche ou
		// haut, qui grandit vers la gauche et le haut.
		if (event.altKey) onresize(dx ? 'left' : 'top', dx ? -dx : -dy);
		else onresize(dx ? 'right' : 'bottom', dx || dy);
	}

	/** @param {PointerEvent} event */
	function grab(event) {
		const target = /** @type {Element} */ (event.target);
		if (locked || target.closest('.command, .edge, .corner')) return;
		ondrag(event);
	}
</script>

{#snippet icon(/** @type {string} */ path)}
	<svg viewBox="0 0 24 24" aria-hidden="true">
		<path d={path} />
	</svg>
{/snippet}

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
	class="editor"
	class:locked
	bind:this={editor}
	role="group"
	aria-label={t('Carte {title}', { title })}
	onpointerdown={grab}
>
	<button
		type="button"
		class="grip cw-tag"
		style={tag.style}
		data-handle={index}
		aria-label={locked
			? t('{title}, verrouillée, {w} sur {h} cases. L : libérer. Suppr : retirer.', {
					title,
					w,
					h
				})
			: t(
					'Déplacer {title}, {w} sur {h} cases. Flèches : déplacer. Maj + flèches : bords droit et bas. Alt + Maj + flèches : bords gauche et haut. L : verrouiller. Suppr : retirer.',
					{ title, w, h }
				)}
		{onkeydown}
	>
		{#if !locked}<span class="dots" aria-hidden="true">⠿</span>{/if}
		<span class="name">{tag.text || title.toUpperCase()}</span>
	</button>

	{#if ontabs}
		<div class="tools font-mono">
			<button
				type="button"
				class="command"
				title={t('Onglets de la carte')}
				aria-label={t('Choisir les onglets de {title}', { title })}
				onclick={ontabs}>{@render icon('M3 8h6l2-3h10v14H3z')}</button
			>
		</div>
	{/if}

	<button
		type="button"
		class="command lock"
		aria-pressed={locked}
		title={locked
			? t('Déverrouiller : la carte peut de nouveau être déplacée')
			: t('Verrouiller la position et la taille')}
		aria-label={locked
			? t('Déverrouiller {title}', { title })
			: t('Verrouiller {title}', { title })}
		onclick={onlock}
		>{@render icon(
			locked ? 'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z' : 'M7 11V8a5 5 0 0 1 9.6-2M5 11h14v10H5z'
		)}</button
	>
	<button
		type="button"
		class="command remove"
		title={t('Retirer')}
		aria-label={t('Retirer {title}', { title })}
		onclick={onremove}>{@render icon('M6 6l12 12M18 6L6 18')}</button
	>

	<span class="size font-mono" aria-hidden="true">{w} × {h}</span>

	<!-- Les bords se tirent à la souris ou au doigt ; le clavier passe par la poignée. -->
	{#each locked ? [] : EDGES as edge (edge)}
		<div
			class="edge {edge}"
			role="presentation"
			title={t('Redimensionner le bord')}
			onpointerdown={(event) => onedge(event, [edge])}
		></div>
	{/each}
	{#each locked ? [] : CORNERS as [side, end] (`${side}-${end}`)}
		<div
			class="corner {side} {end}"
			role="presentation"
			title={t('Redimensionner le coin')}
			onpointerdown={(event) => onedge(event, [side, end])}
		></div>
	{/each}
</div>

<style>
	/* Un titre ou ses commandes posés sur le trait dépasseraient autour de la poignée. */
	:global([data-card-title] [data-slot]:has(> .editor) :is(h2.cw-tag, .actions, .card-state)) {
		visibility: hidden;
	}
	.editor {
		--tool: max(2.25rem, 36px);
		position: absolute;
		inset: 0;
		z-index: 6;
		display: flex;
		align-items: flex-start;
		gap: 0.3rem;
		padding: 5px;
		overflow: hidden;
		outline: 1px dashed var(--color-bright);
		outline-offset: -1px;
		background: rgb(0 0 0 / 0.62);
		cursor: grab;
		touch-action: none;
	}
	.grip {
		flex: 0 1 auto;
		gap: 0.4rem;
		min-width: 0;
		margin-right: auto;
		border: 0;
		cursor: grab;
	}
	.grip:focus-visible {
		--tag-bg: #fff;
		outline: none;
	}
	.dots {
		font-size: 1rem;
		line-height: 1;
	}
	/* Une étiquette plus large que la carte revient à la ligne plutôt que d'être coupée. */
	.name {
		white-space: normal;
		overflow-wrap: anywhere;
		text-align: left;
	}
	.tools {
		flex: none;
		display: flex;
		border: 1px solid var(--color-bright);
	}
	.command {
		flex: none;
		display: grid;
		place-items: center;
		width: var(--tool);
		height: var(--tool);
		padding: 0;
		border: 0;
		background: #000;
		color: var(--acc);
		cursor: pointer;
	}
	.tools .command {
		height: calc(var(--tool) - 2px);
	}
	svg {
		display: block;
		width: var(--icon);
		height: var(--icon);
		fill: none;
		stroke: currentColor;
		stroke-width: 2.2;
		stroke-linecap: square;
	}
	.command:hover {
		background: var(--acc);
		color: #000;
	}
	.remove {
		box-shadow: inset 0 0 0 1px var(--color-bright);
		color: #fff;
	}
	.remove:hover {
		background: #fff;
		color: #000;
	}
	.lock {
		box-shadow: inset 0 0 0 1px var(--color-bright);
		color: var(--color-bright);
	}
	.lock[aria-pressed='true'] {
		background: var(--acc);
		color: #000;
	}
	/* Verrouillée : plus rien ne s'attrape, le pointeur le dit ; le contour se fait plein. */
	.editor.locked,
	.editor.locked .grip {
		cursor: not-allowed;
	}
	.editor.locked {
		outline-style: solid;
		outline-color: var(--acc);
	}
	.grip,
	.tools,
	.lock,
	.remove {
		position: relative;
		z-index: 2;
	}
	.size {
		position: absolute;
		left: 50%;
		bottom: 1rem;
		transform: translateX(-50%);
		padding: 0.1rem 0.45rem;
		background: #000;
		color: var(--color-bright);
		font-size: 0.8rem;
		font-variant-numeric: tabular-nums;
		pointer-events: none;
	}
	/* Les quatre bords : une bande à attraper, et un trait qui s'allume au survol. */
	.edge {
		position: absolute;
		z-index: 1;
		touch-action: none;
	}
	.edge::after {
		content: '';
		position: absolute;
		background: var(--color-bright);
	}
	.edge.left,
	.edge.right {
		top: 0.75rem;
		bottom: 0.75rem;
		width: 0.75rem;
		cursor: ew-resize;
	}
	.edge.left {
		left: 0;
	}
	.edge.right {
		right: 0;
	}
	.edge.left::after,
	.edge.right::after {
		top: 50%;
		width: 0.25rem;
		height: 3.5rem;
		max-height: 60%;
		transform: translateY(-50%);
	}
	.edge.left::after {
		left: 0.15rem;
	}
	.edge.right::after {
		right: 0.15rem;
	}
	.edge.top,
	.edge.bottom {
		left: 0.75rem;
		right: 0.75rem;
		height: 0.75rem;
		cursor: ns-resize;
	}
	.edge.top {
		top: 0;
	}
	.edge.bottom {
		bottom: 0;
	}
	.edge.top::after,
	.edge.bottom::after {
		left: 50%;
		width: 3.5rem;
		max-width: 60%;
		height: 0.25rem;
		transform: translateX(-50%);
	}
	.edge.top::after {
		top: 0.15rem;
	}
	.edge.bottom::after {
		bottom: 0.15rem;
	}
	.edge:hover::after {
		background: #fff;
		box-shadow: 0 0 0.6rem #fff;
	}
	/* Les quatre coins : dans l'angle laissé libre par les bords, au-dessus des boutons voisins. */
	.corner {
		position: absolute;
		z-index: 3;
		width: 0.75rem;
		height: 0.75rem;
		touch-action: none;
	}
	.corner.left {
		left: 0;
	}
	.corner.right {
		right: 0;
	}
	.corner.top {
		top: 0;
	}
	.corner.bottom {
		bottom: 0;
	}
	.corner.left.top,
	.corner.right.bottom {
		cursor: nwse-resize;
	}
	.corner.right.top,
	.corner.left.bottom {
		cursor: nesw-resize;
	}
	/* Un angle dessiné, comme les traits des bords. */
	.corner::after {
		content: '';
		position: absolute;
		width: 0.55rem;
		height: 0.55rem;
		border: 0 solid var(--color-bright);
	}
	.corner.left::after {
		left: 0.15rem;
		border-left-width: 0.2rem;
	}
	.corner.right::after {
		right: 0.15rem;
		border-right-width: 0.2rem;
	}
	.corner.top::after {
		top: 0.15rem;
		border-top-width: 0.2rem;
	}
	.corner.bottom::after {
		bottom: 0.15rem;
		border-bottom-width: 0.2rem;
	}
	.corner:hover::after {
		border-color: #fff;
		filter: drop-shadow(0 0 0.3rem #fff);
	}
	/* Au doigt, les coins du bas s'élargissent : ceux du haut laissent leurs boutons accessibles. */
	@media (pointer: coarse) {
		.corner.bottom {
			width: 1.75rem;
			height: 1.75rem;
		}
	}
</style>
