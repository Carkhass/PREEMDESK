<script>
	import { tick } from 'svelte';
	import { glitchCard } from '#lib/fx/glitch.js';
	import { autoScroll } from '#lib/fx/auto-scroll.js';
	import { startListDrag } from '#lib/fx/list-drag.js';
	import { marquee } from '#lib/fx/marquee.js';
	import { fitRange, polylinePoints } from '#lib/format.js';
	import Panel from '#lib/ui/Panel.svelte';
	import { boardRows, filterServices, moveWithin, orderServices, sortServices } from './filter.js';

	/**
	 * @type {{
	 *   data: any,
	 *   status: 'ok' | 'warn' | 'down' | 'loading',
	 *   options?: { xl?: boolean, sort?: string },
	 *   tabs?: import('svelte').Snippet,
	 *   searching?: boolean,
	 *   order?: string[],
	 *   onorder?: (names: string[]) => void,
	 *   message?: string
	 * }}
	 */
	let {
		data,
		status,
		options = {},
		tabs,
		searching = false,
		order = [],
		onorder,
		message = ''
	} = $props();
	/** Présent le temps d'ordonner les services : les tuiles s'attrapent. */
	const arranging = $derived(!!onorder);

	/** Couleur de groupe, couleur d'état. */
	const GROUPS = [
		{ id: 'medias', label: 'médias', color: 'var(--acc)' },
		{ id: 'maison', label: 'maison', color: 'var(--sec)' },
		{ id: 'infra', label: 'infra', color: 'var(--d3)' },
		{ id: 'outils', label: 'outils', color: 'var(--d4)' }
	];
	const STATES = {
		up: 'var(--color-green)',
		warn: 'var(--color-warn)',
		off: 'var(--color-red)',
		unknown: 'var(--color-line)'
	};

	/** @param {string} group */
	const groupColor = (group) => GROUPS.find((g) => g.id === group)?.color ?? 'var(--acc)';

	/** Groupe affiché, tous par défaut. @type {string | null} */
	let group = $state(null);

	/** Un filtre laisse de la place : autant s'en servir pour afficher la forme agrandie, sans plus. */
	const filtering = $derived(!!group && !searching && !arranging);
	const rich = $derived(!!options.xl || filtering);

	/**
	 * @param {MouseEvent} event
	 * @param {string | null} next
	 */
	function chooseGroup(event, next) {
		if (next !== group) glitchCard(/** @type {Element} */ (event.currentTarget));
		group = next;
	}

	// Seuls les groupes réellement utilisés servent de filtre. Une recherche voit tous les services.
	const groups = $derived(
		GROUPS.filter(({ id }) => data?.services.some((/** @type {any} */ s) => s.group === id))
	);
	const visible = $derived(
		!data
			? []
			: arranging
				? orderServices(data.services, order)
				: sortServices(
						filterServices(data.services, { group: searching ? null : group }),
						options.sort,
						order
					)
	);
	const everything = $derived([
		...(data?.services ?? []),
		...(data?.managers ?? []).flatMap((/** @type {any} */ manager) => manager.dots)
	]);
	const counts = $derived(
		data
			? {
					up: everything.filter((s) => s.state === 'up').length,
					warn: everything.filter((s) => s.state === 'warn').length,
					off: everything.filter((s) => s.state === 'off').length
				}
			: null
	);

	/** Service attrapé : sa place reste marquée pendant que sa copie suit le pointeur. @type {string | null} */
	let held = $state(null);
	let announcement = $state('');
	$effect(() => {
		if (!arranging) announcement = '';
	});

	/** Par gestionnaire, s'il y en a. Ordonner à la main reste une liste à plat. */
	const servicesByName = $derived(
		new Map((data?.services ?? []).map((/** @type {any} */ s) => [s.name, s]))
	);
	const DOT_RANK = { off: 0, up: 1, stopped: 2 };
	const managers = $derived(
		(data?.managers ?? [])
			.map((/** @type {any} */ manager) => {
				const own = manager.services.flatMap((/** @type {string} */ name) => {
					const service = servicesByName.get(name);
					return service ? [service] : [];
				});
				// Le temps d'ordonner, tout est là, dans l'ordre choisi.
				const tiles = arranging
					? orderServices(own, order)
					: sortServices(
							filterServices(own, { group: searching ? null : group }),
							options.sort,
							order
						);
				// Un filtre de groupe ne cache jamais une panne.
				const dots = [...manager.dots]
					.filter((dot) => searching || !group || dot.state === 'off')
					.sort(
						(a, b) =>
							DOT_RANK[/** @type {'off' | 'up' | 'stopped'} */ (a.state)] -
							DOT_RANK[/** @type {'off' | 'up' | 'stopped'} */ (b.state)]
					);
				// Ce qui demande une action d'abord : une panne remonte en haut de sa colonne.
				const isDown = (/** @type {any} */ dot) => dot.state === 'off';
				return {
					...manager,
					tiles,
					dots,
					failing: dots.filter(isDown),
					calm: dots.filter((dot) => !isDown(dot)),
					count: tiles.length + dots.length,
					alert:
						dots.some(isDown) || tiles.some((/** @type {any} */ service) => service.state === 'off')
				};
			})
			.filter((/** @type {any} */ manager) => manager.count)
	);

	/** Largeur minimale d'une cellule, en rem, écart compris : celle du nom le plus courant. */
	const CELL_REM = 7.9;
	const MANAGER_GAP_REM = 0.7;
	/** Ce que le socle prend en largeur : ses marges et son liseré. */
	const MANAGER_PADDING_REM = 1.1;

	/** @type {HTMLElement | undefined} */
	let board = $state();
	/** Avant la première mesure (rendu serveur), une largeur courante : la carte ne s'étire pas au chargement. */
	let boardWidth = $state(1100);
	let rem = $state(16);
	$effect(() => {
		if (!board) return;
		const element = board;
		const fit = () => {
			if (element.clientWidth) boardWidth = element.clientWidth;
			rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
		};
		fit();
		const observer = new ResizeObserver(fit);
		observer.observe(element);
		return () => observer.disconnect();
	});
	const rows = $derived(
		boardRows(
			managers.map((/** @type {any} */ manager) => manager.count),
			boardWidth - managers.length * MANAGER_PADDING_REM * rem,
			CELL_REM * rem,
			MANAGER_GAP_REM * rem
		)
	);
	/** Colonnes d'un gestionnaire : c'est sa part de largeur, pour que toutes les cellules se valent. */
	const columnsOf = (/** @type {number} */ count) => Math.ceil(count / rows);

	/** Gestionnaire visé au survol ou au clavier, et celui épinglé : au doigt, il n'y a pas de survol. */
	let aimed = $state(/** @type {string | null} */ (null));
	let pinned = $state(/** @type {string | null} */ (null));
	const openId = $derived.by(() => {
		// Le temps d'ordonner, les colonnes ne bougent pas sous le pointeur.
		const wanted = arranging ? null : (aimed ?? pinned);
		return managers.some((/** @type {any} */ m) => m.id === wanted) ? wanted : null;
	});

	/** Le survol attend un instant : traverser la carte ne déploie pas tout ce qu'on croise. */
	const AIM_MS = 90;
	/** @type {ReturnType<typeof setTimeout> | undefined} */
	let aimTimer;
	/** @param {string | null} id */
	function aim(id) {
		clearTimeout(aimTimer);
		aimTimer = setTimeout(() => (aimed = id), AIM_MS);
	}

	/** Les noms de chaque gestionnaire, dans l'ordre affiché ; sans gestionnaire, une seule liste. */
	const nameGroups = () =>
		managers.length
			? managers.map((/** @type {any} */ manager) =>
					manager.tiles.map((/** @type {any} */ service) => service.name)
				)
			: [visible.map((/** @type {any} */ service) => service.name)];

	/**
	 * @param {string} name
	 * @param {number} index Rang visé, parmi les tuiles de son gestionnaire.
	 */
	function place(name, index) {
		const siblings =
			nameGroups().find((/** @type {string[]} */ names) => names.includes(name)) ?? [];
		if (siblings[index] === name) return;
		onorder?.(moveWithin(nameGroups(), name, index));
		announcement = `${name} : place ${index + 1} sur ${siblings.length}`;
	}

	/**
	 * @param {PointerEvent} event
	 * @param {string} name
	 */
	function grab(event, name) {
		const chipElement = /** @type {Element} */ (event.currentTarget);
		const parent = /** @type {HTMLElement | null} */ (chipElement.closest('ul'));
		if (!parent || event.button !== 0) return;
		event.preventDefault();
		const before = nameGroups().flat();
		startListDrag(event, {
			list: parent,
			item: /** @type {HTMLElement} */ (chipElement.parentElement),
			onstart: () => (held = name),
			oncell: (index) => place(name, index),
			onend: (kept) => {
				held = null;
				if (!kept) onorder?.(before);
			}
		});
	}

	/**
	 * Flèches : d'une place à gauche ou à droite, d'une rangée en haut ou en bas.
	 * @param {KeyboardEvent} event
	 * @param {string} name
	 */
	async function onChipKey(event, name) {
		const parent = /** @type {Element} */ (event.currentTarget).closest('ul');
		const tiles = /** @type {HTMLElement[]} */ ([
			...(parent?.querySelectorAll('[data-cell]') ?? [])
		]);
		const columns = Math.max(
			1,
			tiles.filter((tile) => tile.offsetTop === tiles[0].offsetTop).length
		);
		const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[
			event.key
		];
		if (!delta) return;
		event.preventDefault();
		event.stopPropagation();
		const siblings =
			nameGroups().find((/** @type {string[]} */ names) => names.includes(name)) ?? [];
		place(name, Math.max(0, Math.min(siblings.indexOf(name) + delta, siblings.length - 1)));
		// Déplacer un élément dans la page lui retire le focus.
		await tick();
		/** @type {HTMLElement | null | undefined} */ (
			parent?.querySelector(`[data-cell="${CSS.escape(name)}"] > .chip`)
		)?.focus();
	}

	/**
	 * Une tuile glisse vers sa nouvelle place, le temps d'ordonner. Le `flip` de Svelte compte en pixels
	 * d'écran, faux sur le desk réduit : ici, le trajet se ramène à l'échelle de la carte.
	 * @param {HTMLElement} node
	 * @param {{ from: DOMRect, to: DOMRect }} rects
	 */
	function slide(node, { from, to }) {
		const scale = to.width / node.offsetWidth || 1;
		const dx = (from.left - to.left) / scale;
		const dy = (from.top - to.top) / scale;
		const still =
			node.closest('.still') !== null || matchMedia('(prefers-reduced-motion: reduce)').matches;
		return {
			duration: !arranging || still || (!dx && !dy) ? 0 : 160,
			/** @param {number} _ @param {number} u */
			css: (_, u) => `transform: translate(${u * dx}px, ${u * dy}px)`
		};
	}
</script>

{#snippet chip(/** @type {any} */ service)}
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<svelte:element
		this={arranging ? 'button' : 'a'}
		class="chip"
		class:alert={service.state === 'off' || service.state === 'warn'}
		class:warn={service.state === 'warn'}
		href={arranging ? undefined : service.href}
		target={arranging ? undefined : '_blank'}
		rel={arranging ? undefined : 'noopener noreferrer'}
		type={arranging ? 'button' : undefined}
		aria-label={arranging ? `Déplacer ${service.name}. Flèches du clavier.` : undefined}
		style="--g:{groupColor(service.group)}"
		onpointerdown={arranging ? (/** @type {PointerEvent} */ e) => grab(e, service.name) : undefined}
		onkeydown={arranging
			? (/** @type {KeyboardEvent} */ e) => onChipKey(e, service.name)
			: undefined}
		use:marquee={`${service.name} · ${service.meta}`}
	>
		<span class="mono-tile">{service.mono}</span>
		<span class="min-w-0 flex-1">
			<span class="cw-clip leading-tight font-semibold text-bright"
				><span>{service.name}</span></span
			>
			<span class="meta cw-clip font-mono text-micro text-label"><span>{service.meta}</span></span>
			{#if service.state === 'off' || service.state === 'warn'}
				<span class="sr-only">{service.state === 'off' ? 'hors ligne' : 'en alerte'}</span>
			{/if}
			{#if options.xl || (filtering && managers.length)}
				<svg class="spark" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
					<polyline
						fill="none"
						stroke={groupColor(service.group)}
						stroke-width="1.2"
						vector-effect="non-scaling-stroke"
						points={polylinePoints(fitRange(service.spark), 100)}
					/>
				</svg>
			{/if}
		</span>
		<span
			class="cw-dot"
			style="--dot:{STATES[/** @type {'up' | 'warn' | 'off' | 'unknown'} */ (service.state)]}"
			title={service.state}
		></span>
	</svelte:element>
{/snippet}

<Panel tag="SERVICES // {data ? everything.length : '—'}" {status} hasData={!!data} {tabs}>
	{#snippet aside()}
		<div class="head-side">
			{#if arranging}
				<!-- À la place des filtres : les tuiles ne bougent pas en passant en mode ordonner. -->
				<p class="m-0 font-mono text-micro text-label" role="status">
					{message ||
						announcement ||
						'Glisse un service à sa place, ou Flèches du clavier. Échap annule.'}
				</p>
			{:else}
				<div class="cw-chain" role="group" aria-label="Filtrer les services par groupe">
					<button
						type="button"
						class="cw-chain-item"
						aria-pressed={group === null}
						onclick={(event) => chooseGroup(event, null)}>TOUS</button
					>
					{#each groups as item (item.id)}
						<button
							type="button"
							class="cw-chain-item group"
							style="--chain-on:{item.color}"
							aria-pressed={group === item.id}
							onclick={(event) => chooseGroup(event, group === item.id ? null : item.id)}
						>
							<span class="cw-square" style="--c:{group === item.id ? '#000' : item.color}"
							></span>{item.label}
						</button>
					{/each}
				</div>
			{/if}
			<span class="font-mono text-[.72rem] whitespace-nowrap text-label">
				<span class="text-green">{counts?.up} up</span> ·
				<span class:cw-warn-text={counts?.warn}>{counts?.warn} warn</span> ·
				<span class:cw-alert-text={counts?.off}>{counts?.off} off</span>
			</span>
		</div>
	{/snippet}

	{#if managers.length}
		<div class="board" class:xl={rich} class:filtering bind:this={board} style="--rows:{rows}">
			{#each managers as manager (manager.id)}
				{@const isOpen = openId === manager.id}
				<!-- svelte-ignore a11y_no_static_element_interactions -->
				<section
					class="manager cw-panel"
					class:open={isOpen}
					class:squeezed={openId && !isOpen}
					style="--columns:{columnsOf(manager.count)}"
					aria-label={manager.name}
					onpointerenter={(event) => {
						if (event.pointerType === 'mouse') aim(manager.id);
					}}
					onpointerleave={(event) => {
						if (event.pointerType === 'mouse') aim(null);
					}}
					onfocusin={() => aim(manager.id)}
					onfocusout={() => aim(null)}
				>
					<div class="manager-top">
						<button
							type="button"
							class="manager-head font-mono"
							class:alert={manager.alert}
							aria-expanded={isOpen}
							onclick={() => (pinned = pinned === manager.id ? null : manager.id)}
						>
							<b>{manager.name}</b>
							<span>{manager.up}/{manager.total}</span>
						</button>
						{#if manager.href}
							<a
								class="manager-open font-mono"
								href={manager.href}
								target="_blank"
								rel="noopener noreferrer"
								title="Ouvrir {manager.name}"
								aria-label="Ouvrir {manager.name}, dans un nouvel onglet"
								><span aria-hidden="true">↗</span></a
							>
						{/if}
					</div>
					<ul
						class="cells m-0 list-none p-0"
						class:arranging
						aria-label={arranging ? `Ordre des services de ${manager.name}` : undefined}
					>
						{#snippet pill(/** @type {any} */ dot)}
							<li
								class="pill font-mono"
								class:off={dot.state === 'off'}
								class:stopped={dot.state === 'stopped'}
								data-search
							>
								<span
									class="cw-dot"
									style="--dot:{dot.state === 'off'
										? 'var(--color-red)'
										: dot.state === 'up'
											? 'var(--color-green)'
											: 'var(--color-line)'}"
								></span>
								{#if dot.state === 'off'}
									<!-- En panne : le nom reste en place, seule la raison défile. -->
									<span class="pill-text">
										<span class="pill-name cw-clip" use:autoScroll={dot.name}
											><span>{dot.name}</span></span
										>
										<span class="pill-why cw-clip" use:autoScroll={dot.meta}
											><span>{dot.meta}</span></span
										>
									</span>
								{:else}
									<span class="pill-text cw-clip" use:autoScroll={`${dot.name} · ${dot.meta}`}
										><span
											>{dot.name}{#if dot.meta}<span class="pill-meta">
													· {dot.meta}</span
												>{/if}</span
										></span
									>
								{/if}
							</li>
						{/snippet}
						{#each manager.failing as dot (dot.name)}{@render pill(dot)}{/each}
						{#each manager.tiles as service (service.name)}
							<li
								class="tile min-w-0"
								class:held={held === service.name}
								data-search
								data-cell={service.name}
								animate:slide
							>
								{@render chip(service)}
							</li>
						{/each}
						{#each manager.calm as dot (dot.name)}{@render pill(dot)}{/each}
					</ul>
				</section>
			{/each}
		</div>
	{:else if visible.length}
		<ul
			class="grid-list m-0 list-none p-0"
			class:xl={options.xl}
			class:arranging
			aria-label={arranging ? 'Ordre des services' : undefined}
		>
			{#each visible as service (service.name)}
				<li
					class="min-w-0"
					class:held={held === service.name}
					data-search
					data-cell={service.name}
					animate:slide
				>
					{@render chip(service)}
				</li>
			{/each}
		</ul>
	{:else}
		<p class="m-0 py-2 font-mono text-data text-label">Aucun service dans cette rubrique.</p>
	{/if}
</Panel>

<style>
	/* Tous les services restent visibles : la grille ne défile jamais. */
	.grid-list {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(11.2rem, 1fr));
		gap: 0.5rem;
		align-content: start;
		--chip-h: max(2.9rem, 44px);
	}
	.grid-list.xl {
		grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr));
		gap: 0.4rem;
		--chip-h: 3.6rem;
	}
	/* Ordonner : une tuile s'attrape partout, sa place reste marquée pendant que sa copie la suit. */
	.grid-list.arranging,
	.cells.arranging {
		position: relative;
	}
	/* Les pastilles n'ont pas de place à choisir : elles s'effacent le temps d'ordonner. */
	.cells.arranging .pill {
		opacity: 0.4;
	}
	.arranging .chip {
		width: 100%;
		text-align: left;
		cursor: grab;
		touch-action: none;
	}
	.arranging .chip:focus-visible {
		outline: 2px solid var(--color-bright);
		outline-offset: 1px;
	}
	.arranging .held .chip {
		outline: 1px dashed var(--color-bright);
		outline-offset: -1px;
	}
	.arranging .held .chip > :global(*) {
		visibility: hidden;
	}
	.arranging :global(.list-ghost) {
		position: absolute;
		top: 0;
		left: 0;
		z-index: 2;
		pointer-events: none;
	}
	:global(.list-ghost) .chip {
		height: 100%;
		background: #08080c;
		border-color: var(--acc);
		cursor: grabbing;
		box-shadow: 0 0.4rem 1rem rgb(0 0 0 / 0.7);
	}
	/* Par gestionnaire : chacun sur son socle, ses tuiles se lisent de gauche à droite puis vers le bas.
	   Les colonnes prennent toute la largeur, et chacun en reçoit selon ce qu'il contient : la carte reste
	   remplie. Viser un gestionnaire élargit ses colonnes aux dépens des autres : rien ne change de rangée,
	   et la hauteur ne bouge pas. */
	.board {
		flex: 1;
		container-type: inline-size;
		display: flex;
		flex-wrap: wrap;
		gap: 0.7rem;
		--row: max(2rem, 24px);
		/* Même dans une carte plus haute que son contenu, une tuile ne dépasse pas sa forme agrandie. */
		--row-max: max(2.5rem, 24px);
		--open: 1.4;
		--squeeze: 0.78;
		/* Un seul pas pour tout ce qui bouge à l'ouverture d'un socle : largeur, texte, mesure. */
		--open-time: 0.18s;
		/* Retenu ici : le socle redéfinit --color-line pour son propre liseré. */
		--tile-line: var(--color-line);
	}
	/* Agrandir : la même grille, assez haute pour afficher la mesure de chacun. La carte reste basse. */
	.board.xl {
		--row: var(--row-max);
	}
	/* Filtré, il reste peu d'objets : les socles se tiennent à ce qu'ils contiennent. */
	.board.filtering {
		align-items: flex-start;
	}
	.board.filtering .cells {
		flex: none;
	}
	@media (pointer: coarse) {
		/* `.board` en tête : la règle de base, plus bas, alignerait le texte en haut de la cible. */
		.board .manager-head {
			align-items: center;
			min-height: 44px;
		}
		.board,
		.board.xl {
			--row: max(2.75rem, 44px);
			--row-max: var(--row);
		}
	}
	.head-side {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: flex-end;
		gap: 0.25rem 0.9rem;
	}
	.manager {
		--cut: 0.5rem;
		--card-bg: rgb(255 255 255 / 0.035);
		--card-blur: none;
		flex: calc(var(--columns) * var(--weight, 1)) 1 0;
		max-width: calc(var(--columns) * var(--weight, 1) * 12rem + 1.1rem);
		gap: 0.3rem;
		padding: 0.4rem 0.5rem 0.5rem;
		/* La largeur maximale suit le même pas : sans transition, elle sauterait d'un coup. */
		transition:
			flex-grow var(--open-time) ease-out,
			max-width var(--open-time) ease-out;
	}
	.manager.open {
		--weight: var(--open);
		--color-line: var(--acc);
	}
	.manager.squeezed {
		--weight: var(--squeeze);
	}
	.manager:has(.manager-head.alert) {
		--color-line: var(--color-red);
	}
	/* Le nom replie ou épingle le socle ; seule la petite flèche mène au gestionnaire. */
	.manager-top {
		display: flex;
		align-items: baseline;
		min-width: 0;
	}
	.manager-open {
		position: relative;
		flex: none;
		padding: 0 0.15rem;
		color: var(--color-label);
		font-size: 0.72rem;
		line-height: 1;
		text-decoration: none;
		opacity: 0;
		transition: opacity 0.15s;
	}
	.manager:hover .manager-open,
	.manager:focus-within .manager-open {
		opacity: 1;
	}
	.manager-open:hover {
		color: var(--acc);
	}
	.manager-open:focus-visible {
		outline: 2px solid var(--color-bright);
		outline-offset: 1px;
	}
	@media (hover: none) {
		.manager-open {
			opacity: 1;
		}
	}
	/* Au doigt : 44 px autour de la flèche, sans la grossir. */
	@media (pointer: coarse) {
		.manager-top {
			align-items: center;
		}
		.manager-open::after {
			content: '';
			position: absolute;
			top: 50%;
			left: 50%;
			width: 44px;
			height: 44px;
			translate: -50% -50%;
		}
	}
	.manager-head {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: baseline;
		gap: 0.5rem;
		padding-right: 0.5rem;
		color: var(--color-label);
		font-size: 0.66rem;
		text-align: left;
		white-space: nowrap;
	}
	.manager-head span {
		margin-left: auto;
	}
	.manager-head b {
		overflow: hidden;
		color: var(--color-bright);
		font-weight: 700;
		letter-spacing: 0.06em;
		text-overflow: ellipsis;
		text-transform: uppercase;
	}
	.manager-head.alert b {
		color: var(--color-red);
	}
	.manager-head:focus-visible {
		outline: 2px solid var(--color-bright);
		outline-offset: 1px;
	}
	.cells {
		display: grid;
		/* Une carte plus haute que son contenu : les cellules prennent la place, plutôt que de laisser un vide. */
		flex: 1;
		grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
		grid-template-rows: repeat(var(--rows), minmax(var(--row), var(--row-max)));
		align-content: start;
		gap: 0.2rem;
	}
	.board .chip {
		gap: 0.35rem;
		height: 100%;
		min-height: 0;
		padding: 0 0.4rem;
		transition: opacity 0.16s;
	}
	/* Le socle fait le regroupement : la couleur du groupe reste sur le trait de gauche, sans bruit autour. */
	.board .chip:not(.alert) {
		border-color: var(--tile-line);
		box-shadow: none;
	}
	.board .chip:not(.alert):hover {
		border-color: var(--acc);
	}
	.board .mono-tile {
		display: none;
	}
	/* Le graphique passe en fond de tuile : il informe sans demander de place. */
	.board .spark {
		position: absolute;
		inset: auto 0 0;
		width: 100%;
		height: 60%;
		margin: 0;
		opacity: 0.4;
		pointer-events: none;
	}
	/* Au repos, le nom seul. Déployé ou agrandi, il cède de la place à la mesure, dans la même hauteur. */
	.board:not(.xl) .manager:not(.open) .meta {
		display: none;
	}
	.board .chip :global(.cw-clip) {
		font-size: 0.86rem;
		line-height: 1.05;
	}
	.manager.open .chip :global(.cw-clip),
	.board.xl .chip :global(.cw-clip) {
		font-size: 0.74rem;
	}
	.board .chip .meta {
		font-size: 0.6rem;
	}
	/* Un socle qui s'ouvre : le nom rapetisse et la mesure se glisse dessous à son pas, au lieu d'apparaître
	   d'un coup. Des animations, pas des transitions : elles ne jouent qu'à l'ouverture. AGRANDIR ou un
	   filtre changent la grille d'un coup, et le texte avec elle ; agrandi, tout est déjà là. */
	.board:not(.xl) .manager.open .chip :global(.cw-clip) {
		animation: name-in var(--open-time) ease-out;
	}
	.board:not(.xl) .manager.open .chip .meta {
		animation: meta-in var(--open-time) ease-out;
	}
	@keyframes name-in {
		from {
			font-size: 0.86rem;
		}
	}
	@keyframes meta-in {
		from {
			max-height: 0;
			opacity: 0;
		}
		to {
			max-height: 1.2em;
		}
	}
	.manager.squeezed .chip,
	.manager.squeezed .pill {
		opacity: 0.6;
	}
	/* Pas un lien : ni cadre, ni survol. Elle dit seulement que ça tourne. */
	.pill {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		min-width: 0;
		padding: 0 0.4rem;
		border-left: 2px solid var(--tile-line);
		color: var(--color-label);
		font-size: 0.66rem;
		transition: opacity 0.16s;
	}
	.pill-text {
		flex: 1;
		min-width: 0;
	}
	.pill-meta {
		display: none;
	}
	.manager.open .pill-meta,
	.board.xl .pill-meta,
	.pill.off .pill-meta {
		display: inline;
	}
	/* Une mesure qui s'ajoute au nom d'une pastille apparaît en fondu, avec l'ouverture du socle. */
	.board:not(.xl) .manager.open .pill:not(.off) .pill-meta {
		animation: reveal var(--open-time) ease-out;
	}
	@keyframes reveal {
		from {
			opacity: 0;
		}
	}
	.pill.off {
		border-left-color: var(--color-red);
		color: var(--color-bright);
	}
	.pill-name,
	.pill-why {
		line-height: 1.15;
	}
	.pill-name {
		font-weight: 700;
	}
	.pill-why {
		color: var(--color-label);
		font-size: 0.62rem;
	}
	.pill.stopped {
		opacity: 0.6;
	}
	@media (prefers-reduced-motion: reduce) {
		.board {
			--open-time: 0s;
		}
		.manager-head,
		.board .chip,
		.pill {
			transition: none;
		}
	}
	:global(.still) .board {
		--open-time: 0s;
	}
	.group {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		text-transform: uppercase;
	}
	.chip {
		position: relative;
		display: flex;
		align-items: center;
		gap: 0.6rem;
		min-width: 0;
		min-height: var(--chip-h);
		padding: 0.3rem 0.6rem;
		background: linear-gradient(
			90deg,
			color-mix(in srgb, var(--g) 10%, transparent),
			rgb(0 0 0 / 0.55) 60%
		);
		border: 1px solid color-mix(in srgb, var(--g) 30%, var(--color-line));
		box-shadow: var(
			--no-glow,
			0 0 calc(0.5rem * var(--glow))
				color-mix(in srgb, var(--g) min(100%, 16% * var(--glow)), transparent)
		);
		color: var(--color-ink);
	}
	/* Hors ligne en rouge, à surveiller en orange : l'état remplace le trait de groupe, pas la tuile. */
	.chip.alert {
		--state: var(--color-red);
		border-color: var(--state);
		background: linear-gradient(
			90deg,
			color-mix(in srgb, var(--state) 16%, transparent),
			rgb(0 0 0 / 0.55) 60%
		);
		box-shadow: var(
			--no-glow,
			inset 0 0 calc(0.9rem * var(--glow))
				color-mix(in srgb, var(--state) min(100%, 12% * var(--glow)), transparent),
			0 0 calc(0.6rem * var(--glow))
				color-mix(in srgb, var(--state) min(100%, 28% * var(--glow)), transparent)
		);
	}
	.chip.warn {
		--state: var(--color-warn);
	}
	.chip.alert::before {
		background: var(--state);
	}
	.chip:hover {
		border-color: var(--acc);
		color: #fff;
	}
	.chip::before {
		content: '';
		position: absolute;
		inset: 0 auto 0 0;
		width: 2px;
		background: var(--g);
	}
	.mono-tile {
		flex: none;
		display: grid;
		place-items: center;
		width: 1.9rem;
		height: 1.9rem;
		border: 1px solid var(--g);
		color: var(--g);
		font-family: var(--font-mono);
		font-size: 0.7rem;
		font-weight: 700;
	}
	.spark {
		display: block;
		width: 100%;
		height: 0.7rem;
		margin-top: 0.1rem;
	}
	/* Sur tablette ou téléphone, les gestionnaires s'empilent et les colonnes se règlent seules. */
	@media (max-width: 1180px) {
		.board {
			flex-direction: column;
			flex-wrap: nowrap;
		}
		/* Sans flex : sa hauteur se calculerait sur une seule colonne, le double de ce qu'il faut. */
		.manager,
		.cells {
			flex: none;
		}
		.manager {
			max-width: none;
		}
		.cells {
			grid-template-rows: none;
			grid-auto-rows: auto;
			grid-template-columns: repeat(auto-fill, minmax(7.4rem, 1fr));
		}
		.board .chip {
			min-height: var(--row);
		}
		.pill {
			min-height: 1.6rem;
		}
		/* Toute la largeur pour l'en-tête : filtres sur une seule ligne, compteurs dessous. */
		:global(.ml-auto:has(> .head-side)) {
			flex-basis: 100%;
			margin-left: 0;
		}
		.head-side {
			justify-content: flex-end;
			margin-top: 0.4rem;
		}
		/* Les filtres tiennent sur une ligne ; trop nombreux, elle défile au doigt. */
		.head-side .cw-chain {
			display: flex;
			flex-basis: 100%;
			flex-wrap: nowrap;
			overflow-x: auto;
			scrollbar-width: none;
		}
		.head-side :global(.cw-chain-item) {
			flex: 1 0 auto;
			justify-content: center;
			padding-inline: 0.55rem;
			letter-spacing: 0.04em;
		}
		.head-side :global(.cw-square) {
			display: none;
		}
	}
	/* Carte étroite : deux tuiles par rangée, trois pastilles, et une panne sur toute la largeur. */
	@container (max-width: 34rem) {
		.manager {
			flex-basis: 100%;
			max-width: none;
		}
		.cells {
			grid-template-rows: none;
			grid-auto-rows: auto;
			grid-template-columns: repeat(6, minmax(0, 1fr));
		}
		.cells > .tile {
			grid-column: span 3;
		}
		.board .chip {
			min-height: var(--row);
		}
		.pill {
			grid-column: span 2;
			min-height: 1.6rem;
			padding-inline: 0.3rem;
		}
		.pill.off {
			grid-column: span 6;
			min-height: 2.2rem;
		}
		.tile + .pill {
			grid-column: 1 / span 2;
		}
	}
</style>
