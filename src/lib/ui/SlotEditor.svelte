<script>
	import { onMount } from 'svelte';

	const PADDING_PX = 5;

	/**
	 * Commandes d'une carte en mode édition. Elles la recouvrent : ses liens ne s'ouvrent pas ici,
	 * et toute la carte s'attrape, hors de ses boutons.
	 * @type {{
	 *   title: string,
	 *   index: number,
	 *   height: number | null,
	 *   span: number,
	 *   canSpan: boolean,
	 *   beside: boolean,
	 *   canBeside: boolean,
	 *   ondrag: (event: PointerEvent) => void,
	 *   onnudge: (direction: 'up' | 'down' | 'left' | 'right') => void,
	 *   onresize: (event: PointerEvent) => void,
	 *   onresizetop: (event: PointerEvent) => void,
	 *   onheight: (delta: number | null) => void,
	 *   onspan: () => void,
	 *   onbeside: () => void,
	 *   onremove: () => void,
	 *   ontabs?: (event: MouseEvent) => void
	 * }}
	 */
	let {
		title,
		index,
		height,
		span,
		canSpan,
		beside,
		canBeside,
		ondrag,
		onnudge,
		onresize,
		onresizetop,
		onheight,
		onspan,
		onbeside,
		onremove,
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
		// Le desk peut être posé sur sa table : les marges se comptent dans son repère, pas à l'écran.
		const scale = to.width / editor.offsetWidth || 1;
		// Une carte qui charge encore a l'étiquette rouge d'une panne : la poignée ne la reprend pas.
		const red = getComputedStyle(real).getPropertyValue('--color-red');
		const own = getComputedStyle(real).getPropertyValue('--tag-bg');
		const background = own === red ? '' : own;
		tag = {
			text: real.textContent?.trim() ?? '',
			style: [
				`margin-left:${(from.left - to.left) / scale - PADDING_PX}px`,
				`margin-top:${(from.top - to.top) / scale - PADDING_PX}px`,
				background ? `--tag-bg:${background}` : ''
			].join(';')
		};
	});

	/** @type {Record<string, 'up' | 'down' | 'left' | 'right'>} */
	const ARROWS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };

	/** @param {KeyboardEvent} event */
	function onkeydown(event) {
		const direction = ARROWS[event.key];
		if (!direction) return;
		event.preventDefault();
		onnudge(direction);
	}

	/** @param {KeyboardEvent} event */
	function onresizekey(event) {
		const delta = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
		if (event.key === 'Delete') onheight(null);
		if (delta) onheight(delta);
		if (delta || event.key === 'Delete') event.preventDefault();
	}

	/** @param {PointerEvent} event */
	function grab(event) {
		const target = /** @type {Element} */ (event.target);
		if (target.closest('.command, .resize')) return;
		ondrag(event);
	}
</script>

{#snippet icon(/** @type {string} */ path)}
	<svg viewBox="0 0 24 24" aria-hidden="true">
		<path d={path} />
	</svg>
{/snippet}

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div class="editor" bind:this={editor} role="group" aria-label="Carte {title}" onpointerdown={grab}>
	<button
		type="button"
		class="grip cw-tag"
		style={tag.style}
		data-handle={index}
		aria-label="Déplacer {title}. Flèches du clavier pour changer de place."
		{onkeydown}
	>
		<span class="dots" aria-hidden="true">⠿</span>
		<span class="name">{tag.text || title.toUpperCase()}</span>
	</button>

	<div class="tools font-mono">
		{#if ontabs}
			<button
				type="button"
				class="command"
				title="Onglets de la carte"
				aria-label="Choisir les onglets de {title}"
				onclick={ontabs}>{@render icon('M3 8h6l2-3h10v14H3z')}</button
			>
		{/if}
		{#if height !== null}
			<button
				type="button"
				class="command"
				title="Hauteur automatique"
				aria-label="Rendre à {title} sa hauteur automatique"
				onclick={() => onheight(null)}>{@render icon('M4 12a8 8 0 1 0 2.5-5.8M4 4v4h4')}</button
			>
		{/if}
		{#if canSpan}
			<button
				type="button"
				class="command"
				class:active={span > 1}
				title="Largeur : {span} colonne{span > 1 ? 's' : ''}"
				aria-label="Largeur : {span} colonne{span > 1 ? 's' : ''}. Changer."
				onclick={onspan}>{@render icon('M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4')}</button
			>
		{/if}
		{#if canBeside}
			<button
				type="button"
				class="command"
				class:active={beside}
				title="À côté de la carte précédente"
				aria-pressed={beside}
				aria-label="Placer à côté de la carte précédente"
				onclick={onbeside}>{@render icon('M3 5h7v14H3zM14 5h7v14h-7z')}</button
			>
		{/if}
	</div>

	<button
		type="button"
		class="command remove"
		title="Retirer"
		aria-label="Retirer {title}"
		onclick={onremove}>{@render icon('M6 6l12 12M18 6L6 18')}</button
	>

	<!-- Le clavier passe par la poignée du bas : celle-ci est une commodité pour la souris. -->
	<div
		class="resize top"
		role="presentation"
		title="Hauteur de la carte"
		onpointerdown={onresizetop}
	></div>

	<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
	<div
		class="resize"
		role="slider"
		tabindex="0"
		title="Hauteur de la carte"
		aria-label="Hauteur de {title}, en cases. Flèches haut et bas, Suppr pour la hauteur automatique."
		aria-valuemin="1"
		aria-valuemax="40"
		aria-valuenow={height ?? 0}
		aria-valuetext={height === null ? 'automatique' : `${height} cases`}
		onpointerdown={onresize}
		onkeydown={onresizekey}
	></div>
</div>

<style>
	.editor {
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
	/* L'étiquette de la carte, seule à rester vive sur la carte assombrie. */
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
	.name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.tools {
		flex: none;
		display: flex;
		border: 1px solid var(--color-bright);
	}
	.tools .command + .command {
		border-left: 1px solid var(--color-line);
	}
	.editor {
		--tool: max(2.25rem, 36px);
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
	.command:hover,
	.command.active {
		background: var(--acc);
		color: #000;
	}
	.remove {
		box-shadow: inset 0 0 0 1px var(--color-bright);
		color: #fff;
	}
	/* Bord bas : on tire la carte vers le haut ou vers le bas. */
	.resize {
		position: absolute;
		right: 0;
		bottom: 0;
		left: 0;
		height: 0.75rem;
		cursor: ns-resize;
		touch-action: none;
	}
	.resize::after {
		content: '';
		position: absolute;
		bottom: 0.15rem;
		left: 50%;
		width: 3.5rem;
		height: 0.25rem;
		background: var(--color-bright);
		transform: translateX(-50%);
	}
	.resize.top {
		top: 0;
		bottom: auto;
	}
	.resize.top::after {
		top: 0.15rem;
		bottom: auto;
	}
	/* Le titre et les boutons passent devant la poignée du haut. */
	.grip,
	.tools,
	.remove {
		position: relative;
		z-index: 1;
	}
	.resize:hover::after,
	.resize:focus-visible::after {
		width: 5rem;
		background: #fff;
		box-shadow: 0 0 0.6rem #fff;
	}
	.resize:focus-visible {
		outline: none;
	}
	.remove:hover {
		background: #fff;
		color: #000;
	}
</style>
