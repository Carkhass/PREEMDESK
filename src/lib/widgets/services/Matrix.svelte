<script>
	import { t } from '#lib/i18n/t.js';

	/**
	 * Les services en matrice : une case par service, rangées par gestionnaire, chacun sa teinte de vert
	 * (en ligne). Une panne ou une alerte prend sa couleur d'état et un motif distinct (WCAG 1.4.1), et se
	 * voit d'un coup d'œil. La matrice prend la place qu'on lui laisse, en cases à peu près carrées ; survoler
	 * une case nomme son service, cliquer le focalise dans la liste si `onselect` est fourni.
	 * @type {{
	 *   blocks: { name: string, items: { name: string, state: string }[] }[],
	 *   onselect?: (name: string) => void,
	 *   highlighted?: string | null
	 * }}
	 */
	let { blocks, onselect, highlighted = null } = $props();

	/** Les teintes des gestionnaires, du plus clair au plus sombre, puis en boucle. */
	const TONES = 5;

	const cells = $derived(
		blocks.flatMap((block, b) =>
			block.items.map((item) => ({ ...item, from: block.name, tone: b % TONES }))
		)
	);

	/** @type {number | null} */
	let hovered = $state(null);
	const named = $derived.by(() => {
		const cell = hovered === null ? null : cells[hovered];
		if (!cell) return null;
		const state = {
			off: t('hors ligne'),
			warn: t('en avertissement'),
			stopped: t('arrêté'),
			unknown: t('inconnu')
		};
		return [cell.name, cell.from, state[/** @type {keyof state} */ (cell.state)]]
			.filter(Boolean)
			.join(' · ');
	});

	/** Autant de colonnes que la forme de la place le demande : des cases à peu près carrées. */
	let columns = $state(6);
	/** @type {HTMLDivElement | undefined} */
	let grid = $state();
	$effect(() => {
		if (!grid) return;
		const count = Math.max(1, cells.length);
		let raf = 0;
		const observer = new ResizeObserver(([entry]) => {
			const { width, height } = entry.contentRect;
			if (!width || !height) return;
			cancelAnimationFrame(raf);
			raf = requestAnimationFrame(() => {
				columns = Math.min(count, Math.max(1, Math.round(Math.sqrt((count * width) / height))));
			});
		});
		observer.observe(grid);
		return () => {
			cancelAnimationFrame(raf);
			observer.disconnect();
		};
	});
</script>

<div class="matrix">
	<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
	<div
		class="cells"
		class:selectable={!!onselect}
		bind:this={grid}
		style="--cols:{columns};--rows:{Math.ceil(cells.length / columns)}"
		aria-hidden="true"
		onpointerover={(event) => {
			const index = /** @type {HTMLElement} */ (event.target).dataset.index;
			if (index !== undefined) hovered = Number(index);
		}}
		onpointerleave={() => (hovered = null)}
		onclick={(event) => {
			if (!onselect) return;
			const index = /** @type {HTMLElement} */ (event.target).dataset.index;
			if (index !== undefined && cells[Number(index)]) onselect(cells[Number(index)].name);
		}}
	>
		{#each cells as cell, i (i)}
			<i
				class="t{cell.tone} {cell.state}"
				class:lit={hovered === i || highlighted === cell.name}
				data-index={i}
			></i>
		{/each}
	</div>
	<p class="readout m-0 font-mono">
		{#each blocks.filter((block) => block.name) as block, b (block.name)}
			<span class="item" class:masked={named}
				><i class="t{b % TONES}"></i>{block.name} {block.items.length}</span
			>
		{/each}
		{#if named}<span class="named">{named}</span>{/if}
	</p>
</div>

<style>
	.matrix {
		flex: 1 1 0;
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		min-height: 0;
		overflow: hidden;
	}
	.cells {
		flex: 1 1 0;
		min-height: 2rem;
		max-height: calc(var(--rows) * 3rem);
		overflow: hidden;
		display: grid;
		grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
		grid-template-rows: repeat(var(--rows), minmax(0, 1fr));
		gap: 2px;
	}
	.t0 {
		background: color-mix(in srgb, var(--color-green) 100%, #000);
	}
	.t1 {
		background: color-mix(in srgb, var(--color-green) 55%, #000);
	}
	.t2 {
		background: color-mix(in srgb, var(--color-green) 30%, #000);
	}
	.t3 {
		background: color-mix(in srgb, var(--color-green) 55%, #fff);
	}
	.t4 {
		background: color-mix(in srgb, var(--color-green) 18%, #000);
	}
	/* L'état passe devant le gestionnaire, avec un repère de forme/motif (WCAG 1.4.1 / 1.4.11). */
	.cells.selectable i {
		cursor: pointer;
	}
	.cells .warn {
		background-color: var(--color-warn);
		background-image: repeating-linear-gradient(
			-45deg,
			rgb(0 0 0 / 0.55) 0 2px,
			transparent 2px 5px
		);
		clip-path: polygon(0 0, calc(100% - 4px) 0, 100% 4px, 100% 100%, 0 100%);
		box-shadow: var(--no-glow, 0 0 calc(0.5rem * var(--glow)) var(--color-warn));
	}
	.cells .off {
		background-color: var(--color-red);
		background-image:
			linear-gradient(45deg, transparent 40%, #000 40%, #000 60%, transparent 60%),
			linear-gradient(-45deg, transparent 40%, #000 40%, #000 60%, transparent 60%);
		box-shadow: var(--no-glow, 0 0 calc(0.5rem * var(--glow)) var(--color-red));
	}
	.cells .stopped,
	.cells .unknown {
		background: none;
		box-shadow: inset 0 0 0 1.5px var(--color-label);
	}
	.cells .lit {
		filter: brightness(1.4);
		box-shadow: 0 0 0 1px var(--color-bright);
	}
	.readout {
		display: flex;
		flex-wrap: wrap;
		gap: 0.1rem 0.8rem;
		min-height: 1.6em;
		color: var(--color-label);
		font-size: 0.62rem;
		letter-spacing: 0.06em;
		line-height: 1.3;
	}
	/* Le nom survolé se pose sur la légende, gardée en place : la matrice ne change pas de hauteur. Plus long,
	   il monte sur les dernières cases plutôt que de pousser la carte. */
	.readout {
		position: relative;
	}
	.readout .masked {
		visibility: hidden;
	}
	.named {
		position: absolute;
		inset: auto 0 0;
		background: color-mix(in srgb, var(--color-void) 80%, transparent);
	}
	.item {
		white-space: nowrap;
	}
	.item i {
		display: inline-block;
		width: 0.55rem;
		height: 0.55rem;
		margin-right: 0.3rem;
	}
</style>
