<script>
	import { tick } from 'svelte';
	import { formatBytes } from '#lib/format.js';
	import { glitchCard } from '#lib/fx/glitch.js';
	import { autoScroll } from '#lib/fx/auto-scroll.js';
	import { rootRem } from '#lib/fx/rem.js';
	import Matrix from './Matrix.svelte';
	import { startListDrag } from '#lib/fx/list-drag.js';
	import { marquee } from '#lib/fx/marquee.js';
	import { t } from '#lib/i18n/t.js';
	import Panel from '#lib/ui/Panel.svelte';
	import ServiceLogo from '#lib/ui/ServiceLogo.svelte';
	import { logoOf } from './logos.js';
	import DeadFace from '#lib/ui/DeadFace.svelte';
	import {
		boardRows,
		pillLines,
		filterServices,
		moveWithin,
		orderServices,
		planTileSections,
		serviceGroupIds,
		sortServices
	} from './filter.js';

	/**
	 * @type {{
	 *   data: any,
	 *   status: 'ok' | 'warn' | 'down' | 'loading',
	 *   options?: { xl?: boolean, size?: 'sm' | 'md' | 'lg', groupBy?: boolean, compactPods?: boolean, usage?: boolean, usageBar?: boolean, sort?: string, airy?: boolean, logos?: boolean },
	 *   tabs?: import('svelte').Snippet,
	 *   searching?: boolean,
	 *   order?: string[],
	 *   onorder?: (names: string[]) => void,
	 *   message?: string,
	 *   onoff?: (id: string, on?: boolean) => Promise<string | null>
	 * }}
	 * `onoff` : déclare une tuile éteinte exprès, ou ne la déclare plus.
	 */
	let {
		data,
		status,
		options = {},
		tabs,
		searching = false,
		order = [],
		onorder,
		message = '',
		onoff
	} = $props();
	/** Présent le temps d'ordonner les services : les lignes s'attrapent. */
	const arranging = $derived(!!onorder);

	/** Couleur de groupe, couleur d'état. */
	const GROUPS = [
		{
			id: 'medias',
			get label() {
				return t('médias');
			},
			color: 'var(--acc)'
		},
		{
			id: 'maison',
			get label() {
				return t('maison');
			},
			color: 'var(--sec)'
		},
		{
			id: 'infra',
			get label() {
				return t('infra');
			},
			color: 'var(--d3)'
		},
		{
			id: 'outils',
			get label() {
				return t('outils');
			},
			color: 'var(--d4)'
		}
	];
	const STATES = {
		up: 'var(--color-green)',
		warn: 'var(--color-warn)',
		off: 'var(--color-red)',
		unknown: 'var(--color-line)',
		stopped: 'var(--color-line)'
	};
	/** @param {string} state */
	const stateColor = (state) => STATES[/** @type {keyof STATES} */ (state)] ?? STATES.unknown;
	/** Libellé traduit d'un état de service ou de conteneur. @param {string} state */
	function stateLabel(state) {
		switch (state) {
			case 'up':
				return t('en ligne');
			case 'warn':
				return t('en avertissement');
			case 'off':
				return t('hors ligne');
			case 'stopped':
				return t('arrêté');
			default:
				return t('inconnu');
		}
	}

	const presets = new Map(GROUPS.map((g) => [g.id, g]));
	/** @param {string} group */
	const groupColor = (group) => presets.get(group)?.color ?? 'var(--acc)';

	/** Groupe affiché, tous par défaut. @type {string | null} */
	let group = $state(null);
	/** Filtre rapide dans la carte (vue POULS / `airy`). */
	let query = $state('');
	/** Service mis en évidence après un clic dans la matrice. @type {string | null} */
	let flashed = $state(null);
	/** @type {ReturnType<typeof setTimeout> | undefined} */
	let flashTimer;
	/**
	 * Met en évidence un service (ou un conteneur) depuis la matrice et lève les filtres s'il était masqué.
	 * @param {string} name
	 */
	async function focusService(name) {
		group = null;
		query = '';
		flashed = name;
		clearTimeout(flashTimer);
		flashTimer = setTimeout(() => {
			if (flashed === name) flashed = null;
		}, 1800);
		await tick();
		board
			?.querySelector(`[data-cell="${CSS.escape(name)}"], [data-pod="${CSS.escape(name)}"]`)
			?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
	}

	/**
	 * @param {MouseEvent} event
	 * @param {string | null} next
	 */
	function chooseGroup(event, next) {
		if (next !== group) glitchCard(/** @type {Element} */ (event.currentTarget));
		group = next;
	}

	// Seuls les groupes réellement utilisés servent de filtre. Une recherche voit tous les services.
	const groups = $derived(serviceGroupIds(data?.services ?? [], presets.keys()));
	// Le dernier service d'un groupe peut disparaître entre deux relevés.
	$effect(() => {
		if (data && group && !groups.includes(group)) group = null;
	});
	const visible = $derived(
		!data
			? []
			: arranging
				? orderServices(data.services, order)
				: sortServices(
						filterServices(data.services, {
							group: searching ? null : group,
							query: searching ? '' : query
						}),
						options.sort,
						order
					)
	);
	const everything = $derived([
		...(data?.services ?? []),
		...(data?.managers ?? []).flatMap((/** @type {any} */ manager) => manager.dots)
	]);
	const counts = $derived({
		up: everything.filter((s) => s.state === 'up').length,
		warn: everything.filter((s) => s.state === 'warn').length,
		off: everything.filter((s) => s.state === 'off').length
	});

	/** Service attrapé : sa place reste marquée pendant que sa copie suit le pointeur. @type {string | null} */
	let held = $state(null);
	let announcement = $state('');
	$effect(() => {
		if (!arranging) announcement = '';
	});

	const servicesByName = $derived(
		new Map((data?.services ?? []).map((/** @type {any} */ s) => [s.name, s]))
	);
	const DOT_RANK = { off: 0, up: 1, stopped: 2 };
	/** @param {any} dot */
	const isDown = (dot) => dot.state === 'off';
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
							filterServices(own, {
								group: searching ? null : group,
								query: searching ? '' : query
							}),
							options.sort,
							order
						);
				const needle = searching ? '' : query.trim().toLocaleLowerCase('fr');
				// Un filtre de groupe ne cache jamais une panne.
				const dots = [...manager.dots]
					.filter(
						(dot) =>
							(searching || !group || dot.state === 'off') &&
							(!needle ||
								dot.name.toLocaleLowerCase('fr').includes(needle) ||
								(dot.meta ?? '').toLocaleLowerCase('fr').includes(needle))
					)
					.sort(
						(a, b) =>
							DOT_RANK[/** @type {'off' | 'up' | 'stopped'} */ (a.state)] -
							DOT_RANK[/** @type {'off' | 'up' | 'stopped'} */ (b.state)]
					);
				return {
					...manager,
					own,
					tiles,
					// Ce qui demande une action d'abord : une panne remonte en haut de sa colonne.
					failing: dots.filter(isDown),
					calm: dots.filter((dot) => !isDown(dot)),
					count: tiles.length + dots.length
				};
			})
			.filter((/** @type {any} */ manager) => manager.count)
	);
	/** Sans gestionnaire, une seule liste, sans titre. */
	const sections = $derived(
		managers.length || !visible.length
			? managers
			: [{ id: 'all', name: '', tiles: visible, failing: [], calm: [], count: visible.length }]
	);

	/** Une barre crantée : un cran par service, en blocs par gestionnaire, filtre ou pas. */
	const blocks = $derived(
		(data?.managers ?? []).length
			? data.managers.map((/** @type {any} */ manager) => ({
					name: manager.name,
					items: [
						...manager.services.flatMap((/** @type {string} */ name) => {
							const service = servicesByName.get(name);
							return service ? [{ name, state: service.state }] : [];
						}),
						...manager.dots.map((/** @type {any} */ dot) => ({ name: dot.name, state: dot.state }))
					]
				}))
			: [
					{
						name: '',
						items: (data?.services ?? []).map((/** @type {any} */ s) => ({
							name: s.name,
							state: s.state
						}))
					}
				]
	);

	/** La tuile qu'on déclare éteinte, le temps que ça s'écrive ; ce qui a empêché de l'écrire. */
	let offBusy = $state('');
	let offProblem = $state('');
	/** @param {any} service */
	async function switchOff(service) {
		if (!onoff || offBusy) return;
		offBusy = service.name;
		offProblem = (await onoff(`service:${service.name}`, !service.declared)) ?? '';
		offBusy = '';
	}

	/** En tri par alertes sans filtre, les anomalies sont déjà en tête de liste : inutile de les doubler. */
	const hideIssues = $derived((options.sort ?? 'status') === 'status' && !group && !query.trim());
	const MAX_ISSUES = 3;
	const issues = $derived.by(() => {
		const all = [
			...(data?.managers ?? []).flatMap((/** @type {any} */ manager) => [
				...manager.services.flatMap((/** @type {string} */ name) => {
					const service = servicesByName.get(name);
					return service ? [{ ...service, from: manager.name }] : [];
				}),
				...manager.dots.map((/** @type {any} */ dot) => ({ ...dot, from: manager.name }))
			]),
			...((data?.managers ?? []).length ? [] : (data?.services ?? []))
		].filter((s) => s.state === 'off' || s.state === 'warn');
		return all.sort((a, b) => Number(b.state === 'off') - Number(a.state === 'off'));
	});

	/** Largeur minimale d'une ligne, en rem, écart compris : le nom seul, ou le nom et sa mesure. */
	// `airy` : la scène vide de la vue en étiquettes, qui a la place de colonnes larges.
	const CELL_REM = $derived(
		(options.xl ? 15 : 12) + (options.airy ? 6 : 0) + (options.logos ? 2.5 : 0)
	);
	const MANAGER_GAP_REM = 1;
	/** Hauteur prise au-dessus des tuiles d'un socle : son en-tête et le rembourrage de son cadre. */
	const SOCLE_HEAD_REM = 2.6;

	/** @type {HTMLElement | undefined} */
	let board = $state();
	/** Avant la première mesure (rendu serveur), une largeur courante : la carte ne s'étire pas au chargement. */
	let boardWidth = $state(900);
	let rem = $state(16);
	$effect(() => {
		if (!board) return;
		const element = board;
		let raf = 0;
		const fit = () => {
			if (element.clientWidth) boardWidth = element.clientWidth;
			if (element.clientHeight) boardHeight = element.clientHeight;
			rem = rootRem();
			coarse = matchMedia('(pointer: coarse)').matches;
		};
		fit();
		const observer = new ResizeObserver((entries) => {
			const rect = entries[0]?.contentRect;
			if (
				rect &&
				Math.round(rect.width) === boardWidth &&
				Math.round(rect.height) === boardHeight &&
				rem === rootRem()
			) {
				return;
			}
			cancelAnimationFrame(raf);
			raf = requestAnimationFrame(fit);
		});
		observer.observe(element);
		return () => {
			cancelAnimationFrame(raf);
			observer.disconnect();
		};
	});
	let boardHeight = $state(0);
	let coarse = $state(false);
	/** Au doigt, un titre qui s'ouvre fait 44 px. */
	const headPx = $derived(
		coarse ? Math.max(SOCLE_HEAD_REM * rem, 44 + 0.8 * rem) : SOCLE_HEAD_REM * rem
	);
	/** Largeur sous laquelle une ligne ne garde que son nom. */
	const NAME_REM = 8;
	/** Hauteur d'une ligne et du titre d'un gestionnaire, comme dans le style. */
	const rowPx = $derived(
		coarse ? Math.max(2.75 * rem, 44) : (options.xl ? 2.3 : options.airy ? 1.9 : 1.75) * rem
	);
	/** Taille et groupement : le réordonnancement fonctionne directement en vue S comme en vue L (`md legacy = lg`). */
	const size = $derived((options.size ?? (options.xl ? 'lg' : 'sm')) === 'sm' ? 'sm' : 'lg');
	const groupBy = $derived(arranging ? true : options.groupBy !== false);
	const compactPods = $derived(arranging && size === 'sm' ? false : options.compactPods !== false);
	const showUsage = $derived(!arranging && !!options.usage);
	const showUsageBar = $derived(showUsage && options.usageBar !== false);

	/** @param {{ cpu?: number | null, mem?: number | null, limit?: number | null } | undefined} u */
	const usageCpuText = (u) =>
		u?.cpu === null || u?.cpu === undefined
			? ''
			: `${u.cpu < 10 ? u.cpu.toFixed(1) : Math.round(u.cpu)}%`;
	/** @param {{ cpu?: number | null, mem?: number | null, limit?: number | null } | undefined} u */
	const usageMemText = (u) =>
		u?.mem === null || u?.mem === undefined ? '' : formatBytes(u.mem, { short: true });
	/** @param {{ cpu?: number | null, mem?: number | null, limit?: number | null } | undefined} u */
	const usageLabel = (u) => [usageCpuText(u), usageMemText(u)].filter(Boolean).join(' · ');
	/** @param {{ cpu?: number | null, mem?: number | null, limit?: number | null } | undefined} u */
	const usageCpuPct = (u) =>
		u?.cpu === null || u?.cpu === undefined ? 0 : Math.min(100, Math.max(0, u.cpu));
	/** @param {{ cpu?: number | null, mem?: number | null, limit?: number | null } | undefined} u */
	const usageHint = (u) => {
		if (!u) return '';
		const parts = [];
		const cpu = usageCpuText(u);
		if (cpu) parts.push(`CPU ${cpu}`);
		if (u.mem != null) {
			parts.push(
				u.limit
					? t('RAM {used} sur {limit}', { used: formatBytes(u.mem), limit: formatBytes(u.limit) })
					: `RAM ${formatBytes(u.mem)}`
			);
		}
		return parts.join(' · ');
	};
	/** Sections effectivement affichées (groupées par gestionnaire ou à plat).
	 *  Chaque section porte ses `tiles`, ses pods en panne (`failing`) et ses pods calmes (`calm`)
	 *  qui restent toujours dans leur socle (en puces compactes ou en lignes hauteur `S`). */
	const displaySections = $derived.by(() => {
		if (!groupBy) {
			const failing = sections.flatMap((/** @type {any} */ s) => s.failing);
			const calm = sections.flatMap((/** @type {any} */ s) =>
				s.calm.map((/** @type {any} */ dot) => ({ ...dot, from: s.name }))
			);
			const tiles = visible;
			const count = failing.length + tiles.length + calm.length;
			return count
				? [
						{
							id: 'all',
							name: '',
							href: '',
							up: counts.up,
							total: everything.length,
							failing,
							tiles,
							calm,
							count,
							mainCount: failing.length + tiles.length
						}
					]
				: [];
		}
		return /** @type {any[]} */ (sections)
			.map((section) => ({
				...section,
				calm: section.calm.map((/** @type {any} */ dot) => ({ ...dot, from: section.name })),
				mainCount: section.tiles.length + section.failing.length
			}))
			.filter((section) => section.count > 0);
	});
	/** Largeur la plus grande d'une ligne, comme `--line-max` dans le style. */
	const LINE_MAX_REM = $derived(options.logos ? (options.airy ? 21 : 18.6) : 17);
	/**
	 * Ce que demande le plus long nom affiché, écart compris, sans lire la page : ses lettres, l'icône d'une panne,
	 * la consommation, puis le fondu, le voyant, le logo et leurs écarts.
	 */
	const longestRem = $derived(
		Math.min(
			LINE_MAX_REM,
			Math.max(
				0,
				...displaySections
					.flatMap((/** @type {any} */ s) => [
						...s.failing,
						...s.tiles,
						...(compactPods ? [] : s.calm)
					])
					.map(
						(/** @type {any} */ item) =>
							item.name.length * 0.48 +
							(item.state === 'off' ? 1.35 : 0) +
							(showUsage && item.usage ? usageLabel(item.usage).length * 0.35 + 1 : 0)
					)
			) + (options.logos ? 7.2 : 5.6)
		)
	);
	const PILL_GAP_REM = 0.65;
	/** Largeur d'une puce, écart compris : 0,4 rem par lettre, le voyant et son écart. @param {any} dot */
	const pillRem = (dot) => {
		const cpu = showUsage ? usageCpuText(dot.usage) : '';
		return (dot.name.length + (cpu ? cpu.length + 1 : 0)) * 0.4 + 0.95 + PILL_GAP_REM;
	};
	/**
	 * Le moins de rangées où chaque ligne garde sa mesure (mode `sm`) ; si la carte n'est pas assez haute
	 * pour ça, autant de rangées qu'elle en tient, sans jamais couper les noms.
	 */
	const rows = $derived.by(() => {
		const counts = displaySections.map((/** @type {any} */ section) =>
			compactPods ? Math.max(1, section.mainCount) : section.count
		);
		if (!counts.length) return 1;
		const gap = MANAGER_GAP_REM * rem;
		const withMeta = boardRows(counts, boardWidth, Math.max(CELL_REM, longestRem) * rem, gap);
		const nameOnly = boardRows(counts, boardWidth, NAME_REM * rem, gap);
		if (!boardHeight) return withMeta;
		/** Chaque socle tient en hauteur, ses puces comptées à la largeur qu'il aurait. @param {number} rows */
		const fits = (rows) => {
			const columns = counts.map((count) => Math.ceil(count / rows));
			const pads = displaySections.map((/** @type {any} */ s) => (s.name ? 1.2 : 0));
			const total = (/** @type {number[]} */ list) => list.reduce((sum, n) => sum + n, 0);
			// Flex partage ce que laissent les écarts et le rembourrage des socles.
			const share = (boardWidth / rem - 0.75 * (counts.length - 1) - total(pads)) / total(columns);
			return displaySections.every((/** @type {any} */ section, /** @type {number} */ i) => {
				const lines = compactPods
					? pillLines(
							section.calm.map(pillRem),
							Math.min(columns[i] * share, columns[i] * LINE_MAX_REM - pads[i]) + PILL_GAP_REM
						)
					: 0;
				const strip = lines ? lines * 1.2 + 0.9 : 0;
				return (section.name ? headPx : 0) + rows * rowPx + strip * rem <= boardHeight;
			});
		};
		let best = withMeta;
		while (best > nameOnly && !fits(best)) best -= 1;
		return best;
	});
	/** Tuiles principales d'une section pour `lg` (services + pods en panne uniquement). @param {any} section */
	function mainEntriesOf(section) {
		return [
			...section.failing.map((/** @type {any} */ dot) => ({
				...dot,
				from: section.name,
				pod: true
			})),
			...section.tiles.map((/** @type {any} */ service) => ({
				...service,
				from: section.name,
				pod: false
			}))
		];
	}
	/** Sections du mode tuiles (`lg`) : colonnes entières par socle pour une largeur de tuile uniforme. */
	const tileSections = $derived.by(() => {
		if (size !== 'lg') return [];
		const entries = displaySections.map((/** @type {any} */ section) => {
			const items = mainEntriesOf(section);
			return {
				section,
				items,
				spec: {
					items: items.length,
					pods: section.calm.length,
					hasHeader: Boolean(section.name)
				}
			};
		});
		const plans = planTileSections(
			entries.map((entry) => entry.spec),
			boardWidth,
			boardHeight,
			{
				tileWidth: 13.5 * rem,
				tileHeight: 4.1 * rem,
				tileGap: 0.45 * rem,
				minTileWidth: 10.5 * rem,
				maxTileWidth: 22 * rem,
				sectionGap: 0.75 * rem,
				sectionPad: 1.2 * rem,
				headerHeight: headPx,
				podColWidth: (compactPods ? 6.5 : 12.4) * rem,
				podRowHeight: (compactPods ? 1.3 : 1.75) * rem,
				podChrome: 1.55 * rem
			}
		);
		return entries.map((entry, i) => ({
			section: entry.section,
			items: entry.items,
			grid: plans[i]
		}));
	});
	/** Colonnes d'un gestionnaire : c'est sa part de largeur, pour que toutes les lignes se valent. */
	const columnsOf = (/** @type {number} */ count) => Math.ceil(count / rows);

	/** Les noms de chaque gestionnaire, dans l'ordre affiché. */
	const nameGroups = () =>
		sections.map((/** @type {any} */ section) =>
			section.tiles.map((/** @type {any} */ service) => service.name)
		);

	/**
	 * @param {string} name
	 * @param {number} index Rang visé, parmi les lignes de son gestionnaire.
	 */
	function place(name, index) {
		const siblings =
			nameGroups().find((/** @type {string[]} */ names) => names.includes(name)) ?? [];
		if (siblings[index] === name) return;
		onorder?.(moveWithin(nameGroups(), name, index));
		announcement = t('{name} : place {index} sur {total}', {
			name,
			index: index + 1,
			total: siblings.length
		});
	}

	/**
	 * @param {PointerEvent} event
	 * @param {string} name
	 */
	function grab(event, name) {
		const lineElement = /** @type {Element} */ (event.currentTarget);
		const parent = /** @type {HTMLElement | null} */ (lineElement.closest('ul'));
		if (!parent || event.button !== 0) return;
		event.preventDefault();
		const before = nameGroups().flat();
		startListDrag(event, {
			list: parent,
			item: /** @type {HTMLElement} */ (lineElement.parentElement),
			onstart: () => (held = name),
			oncell: (index) => place(name, index),
			onend: (kept) => {
				held = null;
				if (!kept) onorder?.(before);
			}
		});
	}

	/**
	 * En vue `S`, colonnes verticales (`Up/Down = ±1`) ; en vue `L`, grille horizontale (`Left/Right = ±1`).
	 * @param {KeyboardEvent} event
	 * @param {string} name
	 * @param {boolean} [horizontalGrid]
	 */
	async function onCellKey(event, name, horizontalGrid = false) {
		const parent = /** @type {Element} */ (event.currentTarget).closest('ul');
		const cells = /** @type {HTMLElement[]} */ ([
			...(parent?.querySelectorAll('[data-cell]') ?? [])
		]);
		if (!cells.length) return;
		const stride = horizontalGrid
			? Math.max(1, cells.filter((cell) => cell.offsetTop === cells[0].offsetTop).length)
			: Math.max(1, cells.filter((cell) => cell.offsetLeft === cells[0].offsetLeft).length);
		const delta = (
			horizontalGrid
				? { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -stride, ArrowDown: stride }
				: { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -stride, ArrowRight: stride }
		)[event.key];
		if (!delta) return;
		event.preventDefault();
		event.stopPropagation();
		const siblings =
			nameGroups().find((/** @type {string[]} */ names) => names.includes(name)) ?? [];
		place(name, Math.max(0, Math.min(siblings.indexOf(name) + delta, siblings.length - 1)));
		// Déplacer un élément dans la page lui retire le focus.
		await tick();
		/** @type {HTMLElement | null | undefined} */ (
			parent?.querySelector(`[data-cell="${CSS.escape(name)}"] > :is(.line, .xl-tile)`)
		)?.focus();
	}

	/**
	 * Une ligne glisse vers sa nouvelle place, le temps d'ordonner. Le `flip` de Svelte compte en pixels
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

{#snippet line(/** @type {any} */ service)}
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<svelte:element
		this={arranging ? 'button' : 'a'}
		class="line"
		class:warn={service.state === 'warn'}
		class:off={service.state === 'off'}
		class:idle={service.state === 'unknown' || service.state === 'stopped'}
		href={arranging ? undefined : service.href}
		target={arranging ? undefined : '_blank'}
		rel={arranging ? undefined : 'noopener noreferrer'}
		data-external={!arranging && service.frame === false ? 'true' : undefined}
		type={arranging ? 'button' : undefined}
		aria-label={arranging
			? t('Déplacer {name}. Flèches du clavier.', { name: service.name })
			: undefined}
		style="--g:{groupColor(service.group)}"
		onpointerdown={arranging ? (/** @type {PointerEvent} */ e) => grab(e, service.name) : undefined}
		onkeydown={arranging
			? (/** @type {KeyboardEvent} */ e) => onCellKey(e, service.name, false)
			: undefined}
		use:marquee={`${service.name} · ${service.meta}`}
	>
		{#if options.logos}<ServiceLogo id={logoOf(service)} />{/if}
		<span class="name cw-clip" use:autoScroll={service.name}
			><span
				>{#if service.state === 'off'}<DeadFace />{/if}{service.name}</span
			></span
		>
		<span class="leader" aria-hidden="true"></span>
		<span class="meta font-mono"><span>{service.meta}</span></span>
		{#if showUsage && service.usage}
			<span
				class="usage font-mono"
				class:with-bar={showUsageBar}
				class:hot={(service.usage.cpu ?? 0) >= 80}
				title={usageHint(service.usage)}
			>
				<span>{usageLabel(service.usage)}</span>
				{#if showUsageBar && service.usage.cpu !== null && service.usage.cpu !== undefined}
					<i class="ubar" style="width:{usageCpuPct(service.usage)}%" aria-hidden="true"></i>
				{/if}
			</span>
		{/if}
		{#if service.state !== 'up'}
			<span class="sr-only">{stateLabel(service.state)}</span>
		{/if}
		<span
			class="cw-dot"
			data-state={service.state}
			style="--dot:{stateColor(service.state)}"
			title={stateLabel(service.state)}
		></span>
	</svelte:element>
{/snippet}

<!-- À côté du lien, pas dedans : au survol de ce qui est tombé (ou éteint exprès), à la place de sa mesure. -->
{#snippet offSwitch(/** @type {any} */ service)}
	{#if onoff && !arranging && servicesByName.has(service.name) && (service.state === 'off' || service.declared)}
		<button
			type="button"
			class="switch font-mono"
			disabled={offBusy === service.name}
			aria-label={service.declared
				? t('Ne plus déclarer éteint {name}', { name: service.name })
				: t('Déclarer éteint {name}', { name: service.name })}
			onclick={() => switchOff(service)}
			>{service.declared ? t('Ne plus déclarer éteint') : t('Déclarer éteint')}</button
		>
	{/if}
{/snippet}

{#snippet managerHead(/** @type {any} */ section)}
	{#if section.name}
		<svelte:element
			this={section.href ? 'a' : 'div'}
			class="manager-top font-mono"
			class:manager-open={section.href}
			href={section.href || undefined}
			target={section.href ? '_blank' : undefined}
			rel={section.href ? 'noopener noreferrer' : undefined}
			title={section.href ? t('Ouvrir {name}', { name: section.name }) : undefined}
			aria-label={section.href
				? `${t('Ouvrir {name} dans un nouvel onglet', { name: section.name })} · ${section.up}/${section.total}`
				: undefined}
		>
			<b>{section.name}</b>
			<span class="rule" aria-hidden="true"></span>
			<span class="count">{section.up}/{section.total}</span>
			{#if section.href}<span class="arrow" aria-hidden="true">↗</span>{/if}
		</svelte:element>
	{/if}
{/snippet}

{#snippet tileCard(/** @type {any} */ item)}
	{@const draggable = arranging && !item.pod}
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<svelte:element
		this={draggable ? 'button' : item.pod ? 'div' : 'a'}
		class="xl-tile"
		class:is-pod={item.pod}
		class:warn={item.state === 'warn'}
		class:off={item.state === 'off'}
		class:idle={item.state === 'unknown' || item.state === 'stopped'}
		href={draggable || item.pod ? undefined : item.href}
		target={draggable || item.pod ? undefined : '_blank'}
		rel={draggable || item.pod ? undefined : 'noopener noreferrer'}
		data-external={!draggable && !item.pod && item.frame === false ? 'true' : undefined}
		type={draggable ? 'button' : undefined}
		aria-label={draggable
			? t('Déplacer {name}. Flèches du clavier.', { name: item.name })
			: undefined}
		style="--g:{item.pod ? 'var(--color-line)' : groupColor(item.group)}"
		onpointerdown={draggable ? (/** @type {PointerEvent} */ e) => grab(e, item.name) : undefined}
		onkeydown={draggable
			? (/** @type {KeyboardEvent} */ e) => onCellKey(e, item.name, true)
			: undefined}
		use:marquee={draggable || item.pod ? '' : `${item.name} · ${item.meta}`}
	>
		<span class="xl-top">
			{#if !item.pod && options.logos}<ServiceLogo id={logoOf(item)} />{/if}
			<span class="xl-name cw-clip"
				><span
					>{#if item.state === 'off'}<DeadFace />{/if}{item.name}</span
				></span
			>
			<span
				class="cw-dot"
				data-state={item.state}
				style="--dot:{stateColor(item.state)}"
				title={stateLabel(item.state)}
			></span>
		</span>
		<span class="xl-bottom font-mono">
			<span class="xl-meta cw-clip" title={item.meta || undefined}
				><span>{item.meta || stateLabel(item.state)}</span></span
			>
			{#if showUsage && item.usage}
				<span class="xl-usage" class:hot={(item.usage.cpu ?? 0) >= 80} title={usageHint(item.usage)}
					>{usageLabel(item.usage)}</span
				>
			{:else if !groupBy && item.from}<span class="xl-from">{item.from}</span>{/if}
		</span>
		{#if showUsageBar && item.usage && item.usage.cpu !== null && item.usage.cpu !== undefined}
			<span class="xl-usage-track" aria-hidden="true"
				><i style="width:{usageCpuPct(item.usage)}%" class:hot={(item.usage.cpu ?? 0) >= 80}
				></i></span
			>
		{/if}
		{#if item.state !== 'up'}
			<span class="sr-only">{stateLabel(item.state)}</span>
		{/if}
	</svelte:element>{#if !item.pod}{@render offSwitch(item)}{/if}
{/snippet}

{#snippet sectionPods(/** @type {any[]} */ pods)}
	{#if pods.length}
		{#if compactPods}
			<ul class="pods-pills m-0 list-none p-0">
				{#each pods as dot (dot.from + ':' + dot.name)}
					<li
						class="pod-pill font-mono"
						class:stopped={dot.state === 'stopped'}
						class:flash={flashed === dot.name}
						data-search
						data-pod={dot.name}
						title={[
							dot.name,
							dot.meta,
							showUsage && dot.usage ? usageHint(dot.usage) : '',
							stateLabel(dot.state)
						]
							.filter(Boolean)
							.join(' · ')}
					>
						<span class="cw-dot" data-state={dot.state} style="--dot:{stateColor(dot.state)}"
						></span><span>{dot.name}</span
						>{#if showUsage && dot.usage && usageCpuText(dot.usage)}<span
								class="pill-usage"
								class:hot={(dot.usage.cpu ?? 0) >= 80}>{usageCpuText(dot.usage)}</span
							>{/if}
					</li>
				{/each}
			</ul>
		{:else}
			<ul class="pod-grid m-0 list-none p-0">
				{#each pods as dot (dot.from + ':' + dot.name)}{@render pod(dot)}{/each}
			</ul>
		{/if}
	{/if}
{/snippet}

{#snippet pod(/** @type {any} */ dot)}
	<!-- Pas un lien : ni trait de groupe, ni survol. Elle dit seulement que ça tourne. -->
	<li
		class="pod font-mono"
		class:off={dot.state === 'off'}
		class:stopped={dot.state === 'stopped'}
		class:flash={flashed === dot.name}
		data-search
		data-pod={dot.name}
	>
		<span class="name cw-clip" use:autoScroll={dot.name}
			><span
				>{#if dot.state === 'off'}<DeadFace />{/if}{dot.name}</span
			></span
		>
		<span class="leader" aria-hidden="true"></span>
		{#if dot.meta}
			<span class="meta cw-clip" use:autoScroll={dot.meta}><span>{dot.meta}</span></span>
		{/if}
		{#if showUsage && dot.usage}
			<span
				class="usage font-mono"
				class:hot={(dot.usage.cpu ?? 0) >= 80}
				title={usageHint(dot.usage)}
			>
				<span>{usageLabel(dot.usage)}</span>
			</span>
		{/if}
		{#if dot.state !== 'up'}<span class="sr-only">{stateLabel(dot.state)}</span>{/if}
		<span
			class="cw-dot"
			data-state={dot.state}
			style="--dot:{stateColor(dot.state)}"
			title={stateLabel(dot.state)}
		></span>
	</li>
{/snippet}

<Panel
	tag={options.airy ? 'SERVICES' : `SERVICES//${data ? everything.length : '—'}`}
	{status}
	hasData={!!data}
	{tabs}
>
	{#snippet aside()}
		<div class="head-side">
			{#if arranging}
				<!-- À la place des filtres : les lignes ne bougent pas en passant en mode ordonner. -->
				<p class="m-0 font-mono text-micro text-label" role="status">
					{message ||
						announcement ||
						t('Glisse un service à sa place, ou Flèches du clavier. Échap annule.')}
				</p>
			{:else}
				{#if options.airy && !searching && everything.length}
					<label class="quick-filter font-mono">
						<span aria-hidden="true">⌕</span>
						<input
							type="search"
							bind:value={query}
							placeholder={t('Filtrer…')}
							aria-label={t('Filtrer les services')}
						/>
						{#if query}
							<button
								type="button"
								class="quick-clear"
								onclick={() => (query = '')}
								aria-label={t('Effacer le filtre')}>✕</button
							>
						{/if}
					</label>
				{/if}
				<div class="cw-chain" role="group" aria-label={t('Filtrer les services par groupe')}>
					<button
						type="button"
						class="cw-chain-item"
						aria-pressed={group === null}
						onclick={(event) => chooseGroup(event, null)}>{t('TOUS')}</button
					>
					{#each groups as id (id)}
						{@const label = presets.get(id)?.label ?? id}
						{@const color = groupColor(id)}
						<button
							type="button"
							class="cw-chain-item group"
							style="--chain-on:{color}"
							aria-pressed={group === id}
							onclick={(event) => chooseGroup(event, group === id ? null : id)}
						>
							<span class="cw-square" style="--c:{group === id ? '#000' : color}"></span>{label}
						</button>
					{/each}
				</div>
			{/if}
		</div>
	{/snippet}

	<div class="registry" class:large={size === 'lg'}>
		<!-- Le bilan : ce qui va bien se compte, ce qui ne va pas se nomme. -->
		<aside class="summary" aria-label={t('Bilan des services')}>
			<p class="tally m-0">
				<b>{counts.up}</b><span>/ {everything.length}</span>
				<em class="font-mono">{t('en ligne')}</em>
			</p>
			<Matrix {blocks} onselect={focusService} highlighted={flashed} />
			{#if issues.length}
				<p class="legend m-0 font-mono">
					<span class:cw-warn-text={counts.warn}>{counts.warn} warn</span> ·
					<span class:off-count={counts.off}>{counts.off} off</span>
				</p>
				{#if hideIssues}
					<p class="m-0 font-mono text-micro text-label">
						{t('En tête de liste.')}
					</p>
				{:else}
					<!-- La liste de ce qui ne va pas, chacun vers son interface : quand le tri ou un filtre ne les place pas en tête. -->
					<h3 class="watch m-0 font-mono">{t('À VOIR//{n}', { n: issues.length })}</h3>
					<ul class="issues m-0 list-none p-0">
						{#each issues.slice(0, MAX_ISSUES) as issue (issue.from + issue.name)}
							<li>
								<svelte:element
									this={issue.href ? 'a' : 'div'}
									class="issue"
									class:off={issue.state === 'off'}
									href={issue.href}
									target={issue.href ? '_blank' : undefined}
									rel={issue.href ? 'noopener noreferrer' : undefined}
								>
									<span class="glyph font-mono" aria-hidden="true"
										>{#if issue.state === 'off'}<DeadFace />{:else}!{/if}</span
									>
									<span class="issue-text">
										<span class="issue-head">
											<b class="cw-clip" use:autoScroll={issue.name}><span>{issue.name}</span></b>
											{#if issue.from}<small class="font-mono">{issue.from}</small>{/if}
										</span>
										<span class="cw-clip font-mono" use:autoScroll={issue.meta}
											><span
												>{issue.meta ||
													(issue.state === 'off' ? t('hors ligne') : t('en avertissement'))}</span
											></span
										>
									</span>
								</svelte:element>{@render offSwitch(issue)}
							</li>
						{/each}
					</ul>
					{#if issues.length > MAX_ISSUES}
						<p class="m-0 font-mono text-micro text-label">
							{t('+{n} autres, en tête de leur colonne', { n: issues.length - MAX_ISSUES })}
						</p>
					{/if}
				{/if}
				{#if offProblem}<p class="m-0 font-mono text-micro cw-alert-text" role="alert">
						{offProblem}
					</p>{/if}
			{:else}
				<p class="calm m-0 font-mono">{t('Rien à signaler.')}</p>
			{/if}
		</aside>

		<div class="board-area" bind:this={board}>
			{#if !everything.length}
				<div class="empty-services font-mono">
					<p class="m-0">{t('Aucun service configuré pour le moment.')}</p>
					<p class="m-0 text-label">
						{t('Ajoute tes services HTTP dans')}
						<a href="/settings">/settings</a>
						{t('ou connecte Docker / Portainer.')}
					</p>
				</div>
			{:else if !displaySections.length}
				<p class="m-0 py-2 font-mono text-data text-label">
					{t('Aucun service dans cette rubrique.')}
				</p>
			{:else if size === 'lg'}
				<div class="md-wrap">
					{#each tileSections as { section, items, grid } (section.id)}
						<section
							class="md-section"
							class:cw-socle={!!section.name}
							style="--cols:{grid.cols}"
							aria-label={section.name || t('Services')}
						>
							{@render managerHead(section)}
							{#if items.length}
								<ul
									class="md-grid m-0 list-none p-0"
									class:fill={grid.fill}
									class:arranging
									style="--cols:{grid.cols};--rows:{grid.rows}"
									aria-label={arranging
										? t('Ordre des services de {name}', { name: section.name })
										: undefined}
								>
									{#each items as item ((item.pod ? 'pod:' : 'svc:') + item.from + ':' + item.name)}
										<li
											class="xl-cell min-w-0"
											class:held={arranging && !item.pod && held === item.name}
											class:flash={flashed === item.name}
											data-search
											data-cell={item.pod ? undefined : item.name}
											data-pod={item.pod ? item.name : undefined}
											animate:slide
										>
											{@render tileCard(item)}
										</li>
									{/each}
								</ul>
							{/if}
							{@render sectionPods(section.calm)}
						</section>
					{/each}
				</div>
			{:else}
				<div
					class="board"
					class:airy={options.airy}
					class:logos={options.logos}
					style="--rows:{rows}"
				>
					{#each displaySections as section (section.id)}
						<section
							class="manager"
							class:cw-socle={!!section.name}
							style="--columns:{columnsOf(
								compactPods ? Math.max(1, section.mainCount) : section.count
							)}"
							aria-label={section.name || t('Services')}
						>
							{@render managerHead(section)}
							{#if section.mainCount || !compactPods}
								<ul
									class="lines m-0 list-none p-0"
									class:arranging
									aria-label={arranging
										? t('Ordre des services de {name}', { name: section.name })
										: undefined}
								>
									{#each section.failing as dot (dot.name)}{@render pod(dot)}{/each}
									{#each section.tiles as service (service.name)}
										<li
											class="tile min-w-0"
											class:held={held === service.name}
											class:flash={flashed === service.name}
											data-search
											data-cell={service.name}
											animate:slide
										>
											{@render line(service)}{@render offSwitch(service)}
										</li>
									{/each}
									{#if !compactPods}
										{#each section.calm as dot (dot.name)}{@render pod(dot)}{/each}
									{/if}
								</ul>
							{/if}
							{#if compactPods}{@render sectionPods(section.calm)}{/if}
						</section>
					{/each}
				</div>
			{/if}
		</div>
	</div>
</Panel>

<style>
	/* Le bilan à gauche, le registre à droite : tous les services restent visibles, rien ne défile. */
	.registry {
		flex: 1;
		container-type: inline-size;
		display: flex;
		gap: 1.4rem;
		min-height: 0;
	}
	.head-side {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: flex-end;
		gap: 0.25rem 0.65rem;
	}
	.quick-filter {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		min-height: max(var(--tag-h), 24px);
		padding: 0 0.45rem;
		border: 1px solid var(--color-line);
		background: rgb(255 255 255 / 0.05);
		color: var(--color-label);
		font-size: 0.68rem;
	}
	.quick-filter:focus-within {
		border-color: var(--acc);
		color: var(--color-bright);
	}
	.quick-filter input {
		width: 7.5rem;
		min-width: 0;
		border: 0;
		background: transparent;
		color: var(--color-bright);
		font: inherit;
		outline: none;
	}
	.quick-filter input::placeholder {
		color: var(--color-label);
	}
	.quick-filter input::-webkit-search-cancel-button {
		display: none;
	}
	.quick-clear {
		padding: 0 0.15rem;
		border: 0;
		background: transparent;
		color: var(--color-label);
		font: inherit;
		line-height: 1;
	}
	.quick-clear:hover {
		color: #fff;
	}
	@media (pointer: coarse) {
		.head-side .cw-chain-item {
			min-width: var(--hit);
			justify-content: center;
		}
		.quick-filter {
			min-height: var(--hit);
		}
		.quick-clear {
			min-width: 32px;
			min-height: 32px;
		}
	}
	/* Tous en capitales comme les autres étiquettes ; en desktop, trop nombreux, ils passent à la ligne. */
	.group {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		text-transform: uppercase;
	}

	/* Bilan */
	.summary {
		flex: none;
		width: 13rem;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
	}
	.tally {
		display: flex;
		align-items: baseline;
		gap: 0.45rem;
		font-family: var(--font-display);
		line-height: 0.85;
	}
	.tally b {
		color: var(--color-bright);
		font-size: 3.4rem;
		font-weight: 700;
	}
	.tally span {
		color: var(--color-label);
		font-size: 1.4rem;
		font-weight: 600;
	}
	.tally em {
		margin-left: auto;
		color: var(--color-green);
		font-size: 0.64rem;
		font-style: normal;
		letter-spacing: 0.16em;
		text-transform: uppercase;
	}
	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: 0.1rem 0.5rem;
		color: var(--color-label);
		font-size: 0.64rem;
		letter-spacing: 0.06em;
	}
	.off-count {
		color: var(--down-text, #ff5a5a);
		font-weight: 700;
	}
	.watch {
		margin-top: 0.3rem;
		color: var(--color-label);
		font-size: 0.64rem;
		font-weight: 500;
		letter-spacing: 0.16em;
	}
	.issues {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}
	.issue {
		--state: var(--color-warn);
		display: flex;
		min-height: max(2.6rem, 44px);
		color: var(--color-ink);
		text-decoration: none;
		clip-path: polygon(0 0, calc(100% - 0.5rem) 0, 100% 0.5rem, 100% 100%, 0 100%);
	}
	.issue.off {
		--state: var(--color-red);
	}
	.issue.off .issue-head b {
		color: var(--down-text, #ff5a5a);
	}
	.glyph {
		flex: none;
		display: grid;
		place-items: center;
		width: 1.5rem;
		background: var(--state);
		color: #000;
		font-size: 0.95rem;
		font-weight: 700;
	}
	.issue-text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: 0.1rem;
		padding: 0.3rem 0.6rem;
		background: color-mix(in srgb, var(--state) 12%, transparent);
		color: var(--color-ink);
		font-size: 0.68rem;
	}
	a.issue:hover .issue-text {
		background: color-mix(in srgb, var(--state) 22%, transparent);
	}
	a.issue:focus-visible {
		outline: 2px solid var(--color-bright);
		outline-offset: 1px;
	}
	.issue-head {
		display: flex;
		align-items: baseline;
		gap: 0.5rem;
		min-width: 0;
	}
	.issue-head b {
		flex: 1;
		color: var(--state);
		font-size: 1.05rem;
		font-weight: 700;
		line-height: 1.1;
	}
	.issue-head small {
		flex: none;
		color: var(--color-label);
		font-size: 0.58rem;
		letter-spacing: 0.12em;
	}
	.calm {
		color: var(--color-green);
		font-size: 0.7rem;
	}

	/* Zone principale (registre, grille M ou grille L) + bande compacte éventuelle des conteneurs. */
	.board-area {
		flex: 1;
		min-width: 0;
		min-height: 0;
		display: flex;
		flex-direction: column;
		gap: 0.65rem;
	}
	/* Registre : les gestionnaires côte à côte, leurs lignes de haut en bas puis colonne après colonne.
	   Le moins de rangées qui tienne en largeur : la carte reste basse et remplie. */
	.board {
		flex: 1;
		min-width: 0;
		min-height: 0;
		display: flex;
		align-items: flex-start;
		gap: 0.75rem;
		--row: max(1.75rem, 24px);
		--line-max: 17rem;
	}
	.board.airy {
		--row: max(1.9rem, 24px);
	}
	.board.logos {
		--line-max: 18.6rem;
	}
	.board.logos.airy {
		--line-max: 21rem;
	}
	.manager {
		flex: var(--columns) 1 0;
		min-width: 0;
		max-width: calc(var(--columns) * var(--line-max));
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
	}
	.manager-top {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-width: 0;
		font-size: 0.66rem;
		white-space: nowrap;
	}
	.manager-top b {
		overflow: hidden;
		color: var(--color-bright);
		font-weight: 700;
		letter-spacing: 0.14em;
		text-overflow: ellipsis;
		text-transform: uppercase;
	}
	.rule {
		flex: 1;
		min-width: 0.8rem;
		height: 1px;
		background: var(--color-line);
	}
	.manager-top .count {
		color: var(--color-label);
	}
	/* Un socle qui s'ouvre : son titre est un bandeau, d'un bord à l'autre du cadre, cliquable partout. */
	.manager-open {
		margin: -0.45rem -0.6rem -0.2rem;
		padding: 0.45rem 0.6rem 0.3rem;
		background: color-mix(in srgb, var(--acc) 14%, transparent);
		box-shadow: inset 0 -1px var(--acc);
		clip-path: polygon(0 0, calc(100% - var(--cut)) 0, 100% var(--cut), 100% 100%, 0 100%);
		text-decoration: none;
		transition: background 0.12s;
	}
	.manager-open .rule {
		background: none;
	}
	.manager-open .count {
		color: var(--color-bright);
	}
	.manager-open .arrow {
		color: var(--acc);
		font-size: 0.95rem;
		line-height: 0.7;
	}
	.manager-open:hover,
	.manager-open:focus-visible {
		background: var(--acc-fill);
	}
	.manager-open:is(:hover, :focus-visible) :is(b, .count, .arrow) {
		color: #000;
	}
	/* Un contour serait coupé par l'angle : au clavier, il passe à l'intérieur. */
	.manager-open:focus-visible {
		outline: 2px solid #000;
		outline-offset: -4px;
	}
	@media (pointer: coarse) {
		.manager-open {
			min-height: 44px;
		}
		.board {
			--row: max(2.75rem, 44px);
		}
	}
	.lines {
		display: grid;
		grid-auto-flow: column;
		grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
		grid-template-rows: repeat(var(--rows), var(--row));
		column-gap: 1rem;
		align-content: start;
	}
	.tile,
	.pod {
		container: line / inline-size;
	}
	.tile,
	.issues li {
		position: relative;
	}
	.switch {
		position: absolute;
		inset: 0 0 0 auto;
		visibility: hidden;
		padding: 0 0.6rem;
		background: #000;
		box-shadow: inset 0 0 0 1px var(--color-line);
		color: var(--color-bright);
		font-size: 0.6rem;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}
	.tile:is(:hover, :focus-within) .switch,
	.issues li:is(:hover, :focus-within) .switch {
		visibility: visible;
	}
	.switch:hover,
	.switch:focus-visible {
		box-shadow: inset 0 0 0 1px var(--acc);
	}

	/* Une ligne : trait de groupe, nom, pointillés, mesure, voyant. */
	.line,
	.pod {
		position: relative;
		display: flex;
		align-items: center;
		gap: 0.45rem;
		min-width: 0;
		height: 100%;
		padding: 0 0.3rem 0 0.55rem;
		color: var(--color-bright);
	}
	.line {
		width: 100%;
		text-decoration: none;
		transition: background 0.12s;
	}
	.line::before {
		content: '';
		position: absolute;
		top: 50%;
		left: 0;
		width: 3px;
		height: 1.05rem;
		translate: 0 -50%;
		background: var(--g);
	}
	.line:hover {
		background: color-mix(in srgb, var(--acc) 14%, transparent);
	}
	.line:focus-visible {
		outline: 2px solid var(--color-bright);
		outline-offset: -2px;
	}
	/* Le nom passe avant la mesure : elle rétrécit d'abord, puis disparaît sous 10 rem. */
	/* Il rétrécit aussi, en dernier (sinon un nom très long pousse le voyant hors de la ligne), et défile. */
	.name {
		flex: 0 1 auto;
		max-width: 100%;
		min-width: 0;
	}
	.line .name {
		font-size: 0.98rem;
		font-weight: 600;
		line-height: 1.1;
		/* Rajdhani porte ses capitales au-dessus du milieu de sa boîte (≈1 px, arrondi compris) : le nom
		   redescend au milieu du logo, du trait de groupe et du voyant. */
		translate: 0 0.07em;
	}
	.leader {
		flex: 1 1 0.6rem;
		min-width: 0.6rem;
		border-bottom: 1px dotted var(--color-line);
		translate: 0 0.25rem;
	}
	.meta {
		flex: 0 1000 auto;
		max-width: 60%;
		min-width: 0;
		color: var(--color-label);
		font-size: 0.66rem;
	}
	/* Sur un service, la mesure se montre en entier ou pas du tout : trop longue, elle passe à
	   une seconde ligne, que la hauteur cache (la première garde le repère vide). */
	.line .meta {
		max-width: none;
		height: 1.5em;
		overflow: hidden;
		line-height: 1.5;
	}
	.line .meta::before {
		content: '';
		display: inline-block;
	}
	.line .meta > span {
		display: inline-block;
		white-space: nowrap;
	}
	.usage {
		position: relative;
		flex: none;
		padding: 0.06rem 0.28rem;
		border: 1px solid color-mix(in srgb, var(--color-line) 75%, transparent);
		background: color-mix(in srgb, var(--acc) 6%, transparent);
		color: var(--color-bright);
		font-size: 0.58rem;
		font-variant-numeric: tabular-nums;
		line-height: 1.1;
		white-space: nowrap;
	}
	.usage.with-bar {
		padding: 0.04rem 0.28rem 0.14rem;
	}
	.usage.hot {
		border-color: color-mix(in srgb, var(--color-warn) 55%, transparent);
		color: var(--color-warn);
	}
	.usage .ubar {
		position: absolute;
		left: 0;
		bottom: 0;
		height: 1.5px;
		background: var(--acc);
	}
	.usage.hot .ubar {
		background: var(--color-warn);
	}
	/* Une ligne trop étroite garde son nom : la mesure revient avec AGRANDIR ou plus de place. */
	@container line (max-width: 10rem) {
		.leader,
		.meta,
		.usage {
			display: none;
		}
		.name {
			flex: 1;
		}
	}
	/* Le logo prend la couleur de l'état, et cède sa place au nom dans une ligne étroite. */
	.airy .line {
		--logo-size: max(1.375rem, 22px);
	}
	.line.warn,
	.line.off {
		--logo: var(--state);
	}
	.line.idle {
		--logo: var(--color-label);
	}
	@container line (max-width: 11.6rem) {
		.logos .line .leader,
		.logos .line .meta,
		.logos .line .usage {
			display: none;
		}
		.logos .line {
			gap: 0.3rem;
			padding-left: 0.42rem;
		}
		.logos .line .name {
			flex: 1;
			font-size: 0.92rem;
		}
	}
	/* En panne, la ligne est déjà rouge et marquée : « hors ligne » laisse sa place au nom. */
	@container line (max-width: 13.6rem) {
		.line.off :is(.leader, .meta) {
			display: none;
		}
		.line.off .name {
			flex: 1;
		}
	}
	@container line (max-width: 9rem) {
		.line :global(.logo) {
			display: none;
		}
	}
	.line .cw-dot,
	.pod .cw-dot {
		flex: none;
	}
	/* L'état passe devant le groupe : la ligne entière prend sa couleur, avec un signe pour qui ne la voit pas. */
	.line.warn,
	.line.off {
		--state: var(--color-warn);
		background: color-mix(in srgb, var(--state) 12%, transparent);
		color: var(--state);
	}
	.line.off {
		--state: var(--down-text, #ff5a5a);
		background: color-mix(in srgb, var(--color-red) 12%, transparent);
	}
	.tile.flash .line,
	.pod.flash {
		outline: 2px solid var(--sec);
		outline-offset: -2px;
		background: color-mix(in srgb, var(--sec) 20%, transparent);
	}
	.line.warn::before,
	.line.off::before {
		background: var(--state);
	}
	.line.warn .meta,
	.line.off .meta {
		color: var(--state);
	}
	.line.warn .name::before {
		content: '! ';
	}
	/* Hors ligne : un visage aux yeux en croix, blanc à franges rouge et cyan. Une croix seule se lisait comme
	   un bouton pour fermer. */
	.line.off .name :global(.dead-face) {
		margin-right: 0.35em;
		color: var(--color-ink);
		vertical-align: -0.14em;
	}
	.line.idle {
		color: var(--color-label);
	}
	/* Conteneurs sans lien : en mono, plus discrets, sans trait de groupe. */
	.pod {
		color: var(--color-ink);
		font-size: 0.72rem;
	}
	.pod .meta {
		font-size: 0.62rem;
	}
	.pod .leader {
		border-bottom-color: var(--color-line-soft);
	}
	.pod:not(.off) .cw-dot {
		opacity: 0.65;
	}
	.pod.off {
		background: color-mix(in srgb, var(--color-red) 12%, transparent);
		color: var(--down-text, #ff5a5a);
		font-weight: 700;
	}
	.pod.off .name :global(.dead-face) {
		margin-right: 0.35em;
		vertical-align: -0.14em;
	}
	.pod.off .meta {
		color: var(--down-text, #ff5a5a);
	}
	.pod.stopped {
		color: var(--color-label);
	}
	/* Large (L) : tuiles 2 rangées de hauteur fixe (~2× une ligne `sm`), groupées ou à plat. */
	/* Les socles côte à côte, dimensionnés au nombre exact de colonnes pour des tuiles uniformes. */
	.md-wrap {
		flex: 1;
		min-width: 0;
		min-height: 0;
		display: flex;
		gap: 0.75rem;
		overflow-y: auto;
	}
	.md-section {
		flex: var(--cols) 1 0;
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		min-width: 0;
		min-height: 0;
	}
	.md-section.cw-socle {
		flex-basis: 1.2rem;
	}
	.md-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(13.5rem, 100%), 1fr));
		grid-auto-rows: 4.1rem;
		gap: 0.45rem;
	}
	.md-grid:not(.fill) .xl-tile {
		--logo-size: max(1.65rem, 26px);
	}
	.md-grid:not(.fill) .xl-name {
		font-size: 1.15rem;
	}
	.md-grid:not(.fill) .xl-meta {
		font-size: 0.72rem;
	}
	/* Au doigt, une tuile garde 44 px, quitte à défiler. */
	@media (pointer: coarse) {
		.md-grid {
			--tap: 44px;
		}
	}
	/* Socles côte à côte : la hauteur est comptée, les rangées qui débordent se partagent la place (`planTileSections`).
	   Empilés (écran ou carte étroits), la page défile et les tuiles gardent leur taille. */
	@media (min-width: 1180.02px) {
		@container (min-width: 34.01rem) {
			.md-grid {
				grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
			}
			/* Jamais plus bas qu'une ligne de S : au-delà, le socle s'allonge et la carte défile. */
			.md-section {
				min-height: fit-content;
			}
			.md-grid.fill {
				flex: 1 0 auto;
				grid-template-rows: repeat(var(--rows), minmax(var(--tap, max(1.75rem, 24px)), 1fr));
			}
		}
	}
	.xl-cell {
		position: relative;
		min-height: 0;
	}
	.xl-cell:is(:hover, :focus-within) .switch {
		visibility: visible;
	}
	.xl-cell.flash .xl-tile,
	.pod-pill.flash {
		outline: 2px solid var(--sec);
		outline-offset: -2px;
		background: color-mix(in srgb, var(--sec) 20%, transparent);
	}
	.xl-tile {
		position: relative;
		container-type: size;
		display: grid;
		grid-template-rows: 1fr auto;
		gap: clamp(0.18rem, 6cqh, 0.5rem);
		width: 100%;
		height: 100%;
		min-width: 0;
		min-height: 0;
		border: 0;
		font: inherit;
		text-align: left;
		padding: clamp(0.3rem, 9cqh, 0.7rem) clamp(0.45rem, min(10cqh, 5cqw), 0.8rem)
			clamp(0.3rem, 8cqh, 0.6rem) clamp(0.6rem, min(12cqh, 6cqw), 0.9rem);
		background: linear-gradient(155deg, rgb(255 255 255 / 0.045), rgb(255 255 255 / 0.015) 60%);
		box-shadow: inset 0 0 0 1px var(--color-line-soft);
		clip-path: polygon(0 0, calc(100% - 0.55rem) 0, 100% 0.55rem, 100% 100%, 0 100%);
		color: var(--color-bright);
		text-decoration: none;
		overflow: hidden;
		--logo-size: clamp(1.2rem, min(32cqh, 16cqw), 2.1rem);
		transition:
			background 0.12s,
			box-shadow 0.12s;
	}
	.xl-tile::before {
		content: '';
		position: absolute;
		inset: 0 auto 0 0;
		width: 3px;
		background: var(--g);
	}
	:is(a, button).xl-tile:hover {
		background: color-mix(in srgb, var(--acc) 11%, #08090d);
		box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--acc) 60%, transparent);
	}
	:is(a, button).xl-tile:focus-visible {
		outline: 2px solid var(--color-bright);
		outline-offset: -2px;
	}
	.xl-tile.warn {
		--g: var(--color-warn);
		--logo: var(--color-warn);
		background: color-mix(in srgb, var(--color-warn) 12%, #050507);
		box-shadow: inset 0 0 0 1px rgb(255 159 28 / 0.45);
		color: var(--color-warn);
	}
	.xl-tile.off {
		--g: var(--color-red);
		--logo: var(--down-text, #ff5a5a);
		background: color-mix(in srgb, var(--color-red) 13%, #050507);
		box-shadow: inset 0 0 0 1px rgb(255 26 26 / 0.5);
		color: var(--down-text, #ff5a5a);
	}
	.xl-tile.idle {
		--g: var(--color-line);
		--logo: var(--color-label);
		color: var(--color-label);
	}
	.xl-tile.is-pod {
		background: rgb(255 255 255 / 0.015);
	}
	.xl-top {
		display: flex;
		align-items: center;
		gap: clamp(0.35rem, min(9cqh, 4.5cqw), 0.6rem);
		min-width: 0;
		min-height: 0;
	}
	.xl-name {
		flex: 1;
		min-width: 0;
		font-size: clamp(0.84rem, min(18cqh, 8.2cqw), 1.15rem);
		font-weight: 700;
		line-height: 1.05;
		letter-spacing: 0.015em;
		translate: 0 0.04em;
	}
	.xl-tile.is-pod .xl-name {
		font-family: var(--font-mono);
		font-size: clamp(0.68rem, 17cqh, 0.85rem);
		font-weight: 500;
	}
	.xl-tile.warn .xl-name::before {
		content: '! ';
	}
	.xl-tile.off .xl-name :global(.dead-face) {
		margin-right: 0.35em;
		color: var(--color-ink);
		vertical-align: -0.14em;
	}
	.xl-bottom {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.5rem;
		min-width: 0;
		min-height: clamp(0.85rem, 18cqh, 1.15rem);
		padding-top: clamp(0.12rem, 5cqh, 0.32rem);
		border-top: 1px solid rgb(255 255 255 / 0.05);
	}
	.xl-meta {
		flex: 1;
		min-width: 0;
		color: var(--color-label);
		font-size: clamp(0.68rem, min(14cqh, 6.5cqw), 0.82rem);
		line-height: 1.2;
	}
	.xl-tile.warn .xl-meta {
		color: var(--color-warn);
	}
	.xl-tile.off .xl-meta {
		color: var(--down-text, #ff5a5a);
	}
	.xl-from {
		flex: none;
		color: var(--color-label);
		font-size: 0.56rem;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		opacity: 0.7;
		display: none;
	}
	.xl-usage {
		flex: none;
		color: var(--color-bright);
		font-size: 0.6rem;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.xl-usage.hot {
		color: var(--color-warn);
	}
	.xl-usage-track {
		position: absolute;
		left: 3px;
		right: 0;
		bottom: 0;
		height: 2px;
		background: rgb(255 255 255 / 0.05);
		pointer-events: none;
	}
	.xl-usage-track i {
		display: block;
		height: 100%;
		background: var(--acc);
	}
	.xl-usage-track i.hot {
		background: var(--color-warn);
	}
	.pill-usage {
		color: var(--color-label);
		font-size: 0.58rem;
		font-variant-numeric: tabular-nums;
	}
	.pill-usage.hot {
		color: var(--color-warn);
	}
	@container (min-width: 195px) and (min-height: 62px) {
		.xl-from {
			display: block;
		}
	}
	@container (max-height: 48px) {
		.xl-top {
			--logo-size: max(1.45rem, 22px);
		}
		.xl-name {
			font-size: 1.02rem;
		}
		.xl-meta {
			font-size: 0.64rem;
		}
		.xl-bottom {
			padding-top: 0;
			border-top: 0;
			min-height: 0;
		}
	}
	/* Trop basse pour deux lignes : le nom seul, comme en S, plutôt qu'un texte coupé. */
	@container (max-height: 38px) {
		.xl-top {
			grid-row: 1 / -1;
			--logo-size: max(1.15rem, 18px);
		}
		.xl-bottom {
			display: none;
		}
	}
	/* Conteneurs calmes dans leur socle : soit en puces inline (compact), soit en lignes hauteur `S`. */
	.pod-grid {
		flex: none;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(11.5rem, 1fr));
		grid-auto-rows: max(1.65rem, 23px);
		column-gap: 0.9rem;
		padding-top: 0.35rem;
		border-top: 1px solid var(--color-line-soft);
	}
	.pods-pills {
		flex: none;
		display: flex;
		flex-wrap: wrap;
		gap: 0.2rem 0.65rem;
		padding-top: 0.35rem;
		border-top: 1px solid var(--color-line-soft);
	}
	.pod-pill {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		color: var(--color-ink);
		font-size: 0.66rem;
		white-space: nowrap;
	}
	.pod-pill.stopped {
		color: var(--color-label);
	}
	.pod-pill .cw-dot {
		width: min(var(--dot-size, 10px), 8px);
		height: min(var(--dot-size, 10px), 8px);
		box-shadow: none;
	}

	/* Ordonner : ligne ou tuile s'attrape partout, sa place reste marquée pendant que sa copie la suit. */
	.lines.arranging,
	.md-grid.arranging {
		position: relative;
	}
	/* Les conteneurs n'ont pas de place à choisir : ils s'effacent le temps d'ordonner. */
	.lines.arranging .pod,
	.md-grid.arranging .xl-tile.is-pod {
		opacity: 0.4;
	}
	.arranging :is(.line, .xl-tile:not(.is-pod)) {
		text-align: left;
		cursor: grab;
		touch-action: none;
	}
	.arranging .held :is(.line, .xl-tile) {
		outline: 1px dashed var(--color-bright);
		outline-offset: -1px;
	}
	.arranging .held :is(.line, .xl-tile) > :global(*) {
		visibility: hidden;
	}
	.arranging :global(.list-ghost) {
		position: absolute;
		top: 0;
		left: 0;
		z-index: 2;
		pointer-events: none;
	}
	:global(.list-ghost) :is(.line, .xl-tile) {
		background: #08080c;
		outline: 1px solid var(--acc);
		cursor: grabbing;
		box-shadow: 0 0.4rem 1rem rgb(0 0 0 / 0.7);
	}

	/* Carte étroite, tablette ou téléphone : le bilan passe au-dessus, les gestionnaires s'empilent. */
	@container (max-width: 40rem) {
		.registry {
			flex-direction: column;
		}
		.summary {
			width: auto;
		}
	}
	@container (max-width: 34rem) {
		.board {
			flex-direction: column;
			align-items: stretch;
		}
		.manager {
			max-width: none;
		}
		.md-wrap {
			flex-direction: column;
		}
		.md-section {
			flex: none;
		}
		.lines {
			grid-auto-flow: row;
			grid-template-rows: none;
			grid-auto-rows: var(--row);
			grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr));
		}
	}
	@media (max-width: 1180px) {
		.registry {
			flex: none;
			flex-direction: column;
		}
		.board-area {
			flex: none;
		}
		.summary {
			width: auto;
		}
		.board {
			flex-direction: column;
			align-items: stretch;
		}
		.manager {
			max-width: none;
		}
		.md-wrap {
			flex: none;
			flex-direction: column;
			overflow: visible;
		}
		.md-section {
			flex: none;
		}
		.lines {
			grid-auto-flow: row;
			grid-template-rows: none;
			grid-auto-rows: var(--row);
			grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr));
		}
		/* Toute la largeur pour l'en-tête : filtres sur une seule ligne. */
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
	.empty-services {
		grid-column: 1 / -1;
		align-self: center;
		justify-self: center;
		text-align: center;
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		padding: 1.5rem 1rem;
		font-size: 0.78rem;
		color: var(--color-ink);
	}
	.empty-services a {
		color: var(--acc);
		text-decoration: underline;
	}
</style>
