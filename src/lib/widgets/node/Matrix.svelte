<script>
	import { formatBytes } from '#lib/format.js';
	import { t } from '#lib/i18n/t.js';

	/**
	 * La RAM en matrice : 128 cases, rangées par propriétaire (chaque invité, l'hôte, le cache du noyau,
	 * puis le libre). Survoler une case allume tout ce qui appartient au même propriétaire et le nomme.
	 * Sans détail de la source, deux parts : utilisée et libre.
	 * @type {{
	 *   value: number | null | undefined,
	 *   parts?: { name: string, bytes: number, kind: 'guest' | 'host' | 'cache' | 'free' }[] | null
	 * }}
	 */
	let { value, parts = null } = $props();

	const CELLS = 128;
	const GROUPS = {
		get guest() {
			return t('invités');
		},
		get host() {
			return t('hôte');
		},
		get cache() {
			return t('cache');
		},
		get free() {
			return t('libre');
		}
	};

	const shown = $derived(
		parts?.length
			? parts
			: [
					{ name: t('utilisée'), bytes: value ?? 0, kind: /** @type {const} */ ('host') },
					{ name: t('libre'), bytes: 100 - (value ?? 0), kind: /** @type {const} */ ('free') }
				]
	);
	const total = $derived(shown.reduce((sum, part) => sum + Math.max(0, part.bytes), 0));
	/** Des octets, ou des pourcentages sans détail de la source. */
	const size = (/** @type {number} */ bytes) =>
		parts?.length ? formatBytes(bytes) : `${Math.round(bytes)} %`;

	/** Le propriétaire de chaque case, et la teinte de chaque invité, en alternance. */
	const cells = $derived.by(() => {
		/** @type {{ part: number, kind: string }[]} */
		const list = [];
		let filled = 0;
		let guest = 0;
		shown.forEach((part, index) => {
			filled += Math.max(0, part.bytes);
			const end = index === shown.length - 1 ? CELLS : Math.round((filled / (total || 1)) * CELLS);
			const kind = part.kind === 'guest' ? `guest g${guest++ % 2}` : part.kind;
			while (list.length < end) list.push({ part: index, kind });
		});
		return list;
	});

	/** @type {number | null} */
	let hovered = $state(null);
	/** La case survolée : son propriétaire, à la place de la légende. */
	const named = $derived.by(() => {
		const part = hovered === null ? null : shown[hovered];
		return part ? `${part.name} · ${size(part.bytes)} · ${GROUPS[part.kind]}` : null;
	});
	/** La légende : chaque groupe, sa couleur et sa taille. Sans détail de la source, les deux parts. */
	const legend = $derived(
		parts?.length
			? Object.entries(GROUPS).flatMap(([kind, label]) => {
					const of = shown.filter((part) => part.kind === kind);
					const sum = of.reduce((all, part) => all + part.bytes, 0);
					return of.length
						? [{ kind: kind === 'guest' ? 'g0' : kind, text: `${label} ${size(sum)}` }]
						: [];
				})
			: shown.map((part) => ({ kind: part.kind, text: `${part.name} ${size(part.bytes)}` }))
	);

	/** Autant de colonnes que la forme de la place le demande : des cases à peu près carrées. */
	let columns = $state(32);
	/** @type {HTMLDivElement | undefined} */
	let grid = $state();
	$effect(() => {
		if (!grid) return;
		const observer = new ResizeObserver(([entry]) => {
			const { width, height } = entry.contentRect;
			if (!width || !height) return;
			columns = Math.min(64, Math.max(8, Math.round(Math.sqrt((CELLS * width) / height))));
		});
		observer.observe(grid);
		return () => observer.disconnect();
	});
</script>

<div class="matrix">
	<div
		class="cells"
		bind:this={grid}
		style="--cols:{columns};--rows:{Math.ceil(CELLS / columns)}"
		aria-hidden="true"
		onpointerover={(event) => {
			const part = /** @type {HTMLElement} */ (event.target).dataset.part;
			if (part !== undefined) hovered = Number(part);
		}}
		onpointerleave={() => (hovered = null)}
	>
		{#each cells as cell, i (i)}
			<i class={cell.kind} class:lit={hovered === cell.part} data-part={cell.part}></i>
		{/each}
	</div>
	<p class="readout font-mono">
		{#each legend as item (item.kind)}
			<span class="item" class:masked={named}><i class={item.kind}></i>{item.text}</span>
		{/each}
		<!-- L'échelle, à la suite : la seconde ligne de la légende a la place. -->
		{#if parts?.length}<span class="item" class:masked={named}
				>{t('1 case = {size}', { size: formatBytes(total / CELLS) })}</span
			>{/if}
		{#if named}<span class="named">{named}</span>{/if}
	</p>
</div>

<style>
	.matrix {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		height: 100%;
	}
	.cells {
		flex: 1 1 0;
		min-height: 2.5rem;
		display: grid;
		grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
		grid-template-rows: repeat(var(--rows), minmax(0, 1fr));
		gap: 2px;
	}
	.cells i {
		box-shadow: inset 0 0 0 1px var(--color-line-soft);
	}
	.g0 {
		background: var(--sec);
	}
	.g1 {
		background: color-mix(in srgb, var(--sec) 58%, #000);
	}
	.host {
		background: color-mix(in srgb, var(--color-bright) 62%, #000);
	}
	.cache {
		background: color-mix(in srgb, var(--sec) 20%, #000);
	}
	.cells .guest,
	.cells .host,
	.cells .cache {
		box-shadow: none;
	}
	.cells .lit {
		filter: brightness(1.5);
		box-shadow: 0 0 0 1px var(--color-bright);
	}
	.readout {
		margin: 0;
		font-size: 0.68rem;
		line-height: 1.3;
		color: var(--color-label);
		display: flex;
		flex-wrap: wrap;
		gap: 0 0.7rem;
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
	/* Chaque groupe reste d'un bloc, avec sa couleur : la ligne se coupe entre deux groupes. */
	.item {
		white-space: nowrap;
	}
	.item i {
		display: inline-block;
		width: 0.5rem;
		height: 0.5rem;
		margin-right: 0.3rem;
	}
	.item .free {
		box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-label) 60%, transparent);
	}
</style>
