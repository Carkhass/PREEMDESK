<script>
	import { tick } from 'svelte';
	import { page } from '$app/state';
	import { DEFAULTS, cardVars, paceVars } from '#lib/theme/appearance.js';
	import { themeVars } from '#lib/theme/themes.js';
	import { GAP_REM } from '#lib/widgets/edit.js';
	import { neededCells } from '#lib/widgets/fit.js';
	import { CARD_SIZES, FIT_CONTENT, PLATEAU_CELL_REM } from '#lib/widgets/plateau.js';
	import { WIDGETS } from '#lib/widgets/registry.js';

	/**
	 * Banc d'essai des tailles de cartes (dev seulement) : chaque carte, sur les données de démo, posée
	 * dans un rectangle de cases comme sur le plateau, puis réduite pas à pas. Pour chacune : la plus
	 * petite hauteur et la plus petite largeur où rien ne défile, ne déborde ni n'est tronqué, et ce qui
	 * cloche à son minimum déclaré (`CARD_SIZES`). `?run=1` lance tout au chargement ; le résultat est
	 * aussi dans `window.__bench`.
	 * @type {{ data: { widgets: Record<string, any> } }}
	 */
	let { data } = $props();

	/** Les cartes, et leurs vues qui changent le plus la hauteur. Onglets et bandeau : à part. */
	const CASES = [
		...Object.keys(WIDGETS)
			.filter((type) => type !== 'tabs' && type !== 'ticker')
			.map((type) => ({ type, label: type, options: {} })),
		{
			type: 'node',
			label: 'node (crêtes, matrice, empilé, courbes)',
			options: { cpu: 'ridges', ram: 'matrix', stacked: true, chart: true }
		},
		{ type: 'node', label: 'node (battement, niveau)', options: { cpu: 'beat', ram: 'level' } }
	];

	/** `?cardTitle=engraved&cardFrame=bezel` : le banc avec un autre titre ou cadre de carte. */
	const cardTitle = $derived(page.url.searchParams.get('cardTitle') ?? undefined);
	const cardFrame = $derived(page.url.searchParams.get('cardFrame') ?? undefined);
	const style = `${themeVars(DEFAULTS)};${cardVars(DEFAULTS)};${paceVars(DEFAULTS)};--glow:${DEFAULTS.glowLevel / 100};--gap:${GAP_REM}rem`;

	/** @type {{ type: string, options: any, w: number, h: number } | null} */
	let shown = $state(null);
	/** @type {HTMLElement | undefined} */
	let box = $state();
	/** @type {any[]} */
	let results = $state([]);
	let running = $state(false);
	let progress = $state('');

	/** Ce qui cloche dans la carte affichée : défilement, débordement, texte tronqué. */
	function problemsOf() {
		if (!box) return ['pas de carte'];
		const frame = box.getBoundingClientRect();
		/** @type {Map<string, string>} Le défaut, et le premier élément qui le montre. */
		const found = new Map();
		const name = (/** @type {Element} */ el) =>
			`${el.tagName.toLowerCase()}${el.classList.length ? '.' + [...el.classList].filter((c) => !c.startsWith('svelte-')).join('.') : ''}`;
		const add = (/** @type {string} */ kind, /** @type {Element} */ el) =>
			!found.has(kind) && found.set(kind, name(el));
		for (const node of box.querySelectorAll('*')) {
			const el = /** @type {HTMLElement} */ (node);
			if (el.closest('[popover], .card-state, .title')) continue;
			const css = getComputedStyle(el);
			if (css.display === 'none' || css.visibility === 'hidden') continue;
			const rect = el.getBoundingClientRect();
			if (!rect.width || !rect.height) continue;
			if (/(auto|scroll)/.test(css.overflowY) && el.scrollHeight > el.clientHeight + 1) {
				add('défile', el);
			}
			if (/(auto|scroll)/.test(css.overflowX) && el.scrollWidth > el.clientWidth + 1) {
				add('défile en largeur', el);
			}
			// Un élément qui sort de la carte est coupé par son cadre. Pas un texte qui défile au survol
			// (`.cw-clip`), ni une ligne d'une liste qui défile : celle-ci est déjà comptée.
			const leaf = !el.children.length || el.tagName === 'svg' || el.tagName === 'CANVAS';
			let up = el.parentElement;
			while (up && up !== box && !/(auto|scroll)/.test(getComputedStyle(up).overflowY)) {
				up = up.parentElement;
			}
			const inScroller = up && up !== box && up.scrollHeight > up.clientHeight + 1;
			if (
				leaf &&
				!el.closest('.cw-clip') &&
				((rect.bottom > frame.bottom + 1 && !inScroller) || rect.right > frame.right + 1)
			) {
				add('coupé au bord', el);
			}
			if (css.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1) {
				add('texte tronqué', el);
			}
		}
		return [...found].map(([kind, where]) => `${kind} (${where})`);
	}

	/** @param {string} type @param {any} options @param {number} w @param {number} h */
	async function show(type, options, w, h) {
		shown = { type, options, w, h };
		await tick();
		// Un temps pour que les cartes qui se mesurent (anneaux, matrices) se posent ; pas d'image
		// d'animation : un onglet en arrière-plan n'en reçoit plus.
		await new Promise((done) => setTimeout(done, 80));
		return problemsOf();
	}

	/** La plus petite valeur de `from` à 1 où la carte reste propre, en réduisant d'une case. */
	async function smallest(
		/** @type {(n: number) => Promise<string[]>} */ at,
		/** @type {number} */ from
	) {
		if ((await at(from)).length) return null;
		let n = from;
		while (n > 1 && !(await at(n - 1)).length) n -= 1;
		return n;
	}

	async function runAll() {
		running = true;
		results = [];
		for (const item of CASES) {
			const { type, options } = item;
			progress = item.label;
			const declared = CARD_SIZES[type] ?? { min: [10, 4], def: [16, 8] };
			const [dw, dh] = declared.def;
			const [mw, mh] = declared.min;
			const atDefault = await show(type, options, dw, dh);
			// Ce que le mode édition mesure à cette taille : il devrait retrouver la hauteur minimale.
			const edit = FIT_CONTENT.has(type) && box ? neededCells(box, dh) : null;
			const minH = await smallest((h) => show(type, options, dw, h), dh);
			const minW = await smallest((w) => show(type, options, w, dh), dw);
			// Au plus étroit qui tienne, la hauteur qu'il faut alors.
			const narrowH = minW ? await smallest((h) => show(type, options, minW, h), dh) : null;
			const atMin = await show(type, options, mw, mh);
			results = [
				...results,
				{
					label: item.label,
					fit: FIT_CONTENT.has(type),
					declared: `${mw} × ${mh}`,
					atDefault,
					minH,
					edit,
					minW,
					narrowH,
					atMin
				}
			];
		}
		shown = null;
		progress = '';
		running = false;
		/** @type {any} */ (window).__bench = $state.snapshot(results);
	}

	$effect(() => {
		if (new URLSearchParams(location.search).get('run') === '1') runAll();
		// Pour regarder une carte à la main : __show('storage', 16, 8).
		/** @type {any} */ (window).__show = show;
	});

	const cells = (/** @type {number} */ n) => `calc(${n} * ${PLATEAU_CELL_REM}rem - ${GAP_REM}rem)`;
</script>

<div data-card-title={cardTitle} data-card-frame={cardFrame} class="bench font-mono" {style}>
	<header>
		<h1>Banc d'essai des cartes</h1>
		<button type="button" onclick={runAll} disabled={running}
			>{running ? `… ${progress}` : 'LANCER'}</button
		>
		<p>
			Sur les données de démo, à la taille racine de cette fenêtre. Hauteur et largeur en cases : la
			plus petite où rien ne défile, ne déborde ni n'est tronqué ; « — » : déjà en défaut à la
			taille d'ajout.
		</p>
	</header>

	{#if results.length}
		<table>
			<thead>
				<tr>
					<th>carte</th>
					<th>min déclaré</th>
					<th>haut. min (larg. d'ajout)</th>
					<th>mesure édition</th>
					<th>larg. min</th>
					<th>haut. à larg. min</th>
					<th>à son min déclaré</th>
					<th>à sa taille d'ajout</th>
				</tr>
			</thead>
			<tbody>
				{#each results as row (row.label)}
					<tr>
						<td>{row.label}{row.fit ? ' ·fit' : ''}</td>
						<td>{row.declared}</td>
						<td>{row.minH ?? '—'}</td>
						<td class:bad={row.edit !== null && row.minH !== null && row.edit > row.minH + 1}
							>{row.edit ?? ''}</td
						>
						<td>{row.minW ?? '—'}</td>
						<td>{row.narrowH ?? '—'}</td>
						<td class:bad={row.atMin.length}>{row.atMin.join(', ') || 'ok'}</td>
						<td class:bad={row.atDefault.length}>{row.atDefault.join(', ') || 'ok'}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	{/if}

	{#if shown}
		{@const { Component } = WIDGETS[shown.type]}
		<div class="stage">
			<!-- Une case du plateau, comme dans la page : c'est là que le corps de la carte a sa boîte. -->
			<div class="plateau-cell" style="width:{cells(shown.w)};height:{cells(shown.h)}">
				<div class="slot" bind:this={box}>
					<Component {...data.widgets[shown.type]} options={shown.options} />
				</div>
			</div>
			<p>{shown.type} · {shown.w} × {shown.h}</p>
		</div>
	{/if}
</div>

<style>
	.bench {
		min-height: 100vh;
		padding: 1.5rem;
		background: #000;
		color: var(--color-ink);
		font-size: 0.8rem;
	}
	header {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 1rem;
		margin-bottom: 1rem;
	}
	h1 {
		margin: 0;
		font-size: 1rem;
	}
	button {
		min-height: 2.75rem;
		padding: 0 1rem;
		border: 1px solid var(--acc);
		background: #000;
		color: var(--acc);
		font: inherit;
		cursor: pointer;
	}
	p {
		margin: 0;
		color: var(--color-label);
	}
	table {
		border-collapse: collapse;
		margin-bottom: 1.5rem;
	}
	th,
	td {
		padding: 0.25rem 0.75rem;
		border-bottom: 1px solid var(--color-line);
		text-align: left;
	}
	.bad {
		color: var(--color-warn);
	}
	.stage {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}
	/* Comme une case du plateau (+page.svelte) : la carte remplit son rectangle et en fait un conteneur. */
	.plateau-cell {
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
	}
	.slot {
		position: relative;
		flex: 1;
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
		container: card / size;
	}
</style>
