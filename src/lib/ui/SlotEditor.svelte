<script>
	import { onMount } from 'svelte';

	const PADDING_PX = 5;

	/**
	 * Commandes d'une carte en mode édition. Elles la recouvrent : ses liens ne s'ouvrent pas ici,
	 * et toute la carte s'attrape, hors de ses boutons.
	 * @type {{
	 *   title: string,
	 *   index: number,
	 *   grow: number | null,
	 *   span: number,
	 *   canSpan: boolean,
	 *   beside: boolean,
	 *   canBeside: boolean,
	 *   ondrag: (event: PointerEvent) => void,
	 *   onnudge: (direction: 'up' | 'down' | 'left' | 'right') => void,
	 *   ongrow: (delta: number) => void,
	 *   onspan: () => void,
	 *   onbeside: () => void,
	 *   onremove: () => void
	 * }}
	 */
	let {
		title,
		index,
		grow,
		span,
		canSpan,
		beside,
		canBeside,
		ondrag,
		onnudge,
		ongrow,
		onspan,
		onbeside,
		onremove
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
		const background = getComputedStyle(real).getPropertyValue('--tag-bg');
		tag = {
			text: real.textContent?.trim() ?? '',
			style: [
				`margin-left:${from.left - to.left - PADDING_PX}px`,
				`margin-top:${from.top - to.top - PADDING_PX}px`,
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

	/** @param {PointerEvent} event */
	function grab(event) {
		const target = /** @type {Element} */ (event.target);
		if (target.closest('.command')) return;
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
		{#if grow !== null}
			<button
				type="button"
				class="command"
				title="Moins haute"
				aria-label="Moins haute, part actuelle {grow}"
				onclick={() => ongrow(-1)}
				>{@render icon('M12 3v6M8 6l4 4 4-4M12 21v-6M8 18l4-4 4 4M4 12h16')}</button
			>
			<button
				type="button"
				class="command"
				title="Plus haute"
				aria-label="Plus haute, part actuelle {grow}"
				onclick={() => ongrow(1)}>{@render icon('M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4')}</button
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
		width: 1.45rem;
		height: 1.45rem;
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
	.remove:hover {
		background: #fff;
		color: #000;
	}
</style>
