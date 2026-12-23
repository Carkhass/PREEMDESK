<script>
	import { glitchCard } from '#lib/fx/glitch.js';
	import { playUi } from '#lib/fx/ui-sound.js';
	import { autoScroll } from '#lib/fx/auto-scroll.js';
	import { holdNodePick } from '#lib/fx/node-pick.js';
	import { keyframesStyle, motionKeyframes } from '#lib/fx/path-motion.js';
	import { t } from '#lib/i18n/t.js';
	import Panel from '#lib/ui/Panel.svelte';
	import ServiceLogo from '#lib/ui/ServiceLogo.svelte';
	import ViewMenu from '#lib/ui/ViewMenu.svelte';
	import {
		foldHostFrames,
		layoutColumns,
		lensLinks,
		overviewLayout,
		staggerColumns,
		throughBox
	} from './layout.js';
	import { KIND_LOGOS, logoOf } from '../services/logos.js';
	import { flowPath, linkTip, overview } from './overview.js';
	import { separateLabels, traceLinks } from './route.js';
	import { getContext, tick, untrack } from 'svelte';
	import { TOPOLOGY_DETECT } from '#lib/ui/panel-context.js';
	import { formatRate } from '#lib/format.js';
	import { zoomGraph, ZOOM_LENSES, zoomable } from './zoom.js';

	/**
	 * @type {{
	 *   data: any,
	 *   status: 'ok' | 'warn' | 'down' | 'loading',
	 *   tabs?: import('svelte').Snippet,
	 *   options?: { logos?: boolean },
	 *   picked?: string | null,
	 *   nodePick?: ReturnType<typeof import('#lib/fx/node-pick.js').createNodePick>
	 * }}
	 */
	let { data, status, tabs, options = {}, picked = null, nodePick } = $props();

	const STORAGE_KEY = 'preemdesk.flow.lens';
	/** @type {Record<string, string>} */
	const LENS_TITLES = {
		get acces() {
			return t('ACCÈS');
		},
		get entrant() {
			return t('ENTRANT');
		},
		get stockage() {
			return t('STOCKAGE');
		},
		get sortant() {
			return t('SORTANT');
		},
		get maison() {
			return t('MAISON');
		},
		get tout() {
			return t('TOUT');
		}
	};
	/**
	 * `faint` : secondaire, pâle dans la vue d'ensemble jusqu'au survol d'un de ses blocs.
	 * @type {Record<string, { color: string, dash?: string, name: string, quiet?: boolean, thick?: boolean, faint?: boolean }>}
	 */
	const KINDS = {
		wan: {
			color: 'var(--d4)',
			get name() {
				return t('ligne Internet');
			},
			thick: true
		},
		https: {
			color: 'var(--acc)',
			get name() {
				return t('requêtes');
			}
		},
		http: {
			color: 'var(--acc)',
			get name() {
				return t('requêtes');
			}
		},
		tunnel: {
			color: 'var(--sec)',
			get name() {
				return t('tunnel');
			}
		},
		dns: {
			color: 'var(--color-label)',
			dash: '2 5',
			get name() {
				return t('résolution DNS');
			},
			quiet: true,
			faint: true
		},
		storage: {
			color: 'var(--d3)',
			get name() {
				return t('stockage');
			}
		},
		mount: {
			color: 'var(--color-label)',
			get name() {
				return t('montage');
			}
		},
		backup: {
			color: 'var(--d3)',
			dash: '2 5',
			get name() {
				return t('sauvegarde');
			},
			quiet: true
		},
		vpn: {
			color: 'var(--sec)',
			get name() {
				return t('sortie VPN');
			},
			thick: true
		},
		mqtt: {
			color: 'var(--color-label)',
			get name() {
				return t('messages');
			},
			faint: true
		},
		rtsp: {
			color: 'var(--color-label)',
			get name() {
				return t('vidéo');
			},
			faint: true
		},
		other: {
			color: 'var(--color-label)',
			get name() {
				return t('flux local');
			}
		},
		// Le zoom sur une machine : ce que Caddy mesure, et le compteur de chaque conteneur.
		web: {
			color: 'var(--acc)',
			get name() {
				return t('par Caddy');
			}
		},
		container: {
			color: 'var(--color-ink)',
			get name() {
				return t('trafic du conteneur');
			}
		}
	};
	const QUIET = Object.keys(KINDS).filter((kind) => KINDS[kind].quiet);
	/** @type {Record<string, string>} */
	const NODE_COLORS = {
		proxy: 'var(--acc)',
		tunnel: 'var(--sec)',
		vpn: 'var(--sec)',
		nas: 'var(--d3)',
		dns: 'var(--sec)',
		internet: 'var(--d4)',
		clients: 'var(--d4)',
		device: 'var(--d3)',
		guest: 'var(--acc)',
		host: 'var(--acc)',
		broker: 'var(--d3)',
		service: 'var(--color-ink)'
	};

	let wanted = $state(/** @type {string | null} */ (null));
	$effect(() => {
		try {
			wanted = localStorage.getItem(STORAGE_KEY);
		} catch {
			// Stockage indisponible : la première vue fait l'affaire.
		}
	});
	/** @param {string} id */
	function choose(id) {
		if (id !== lens) {
			glitchCard(stage ?? null);
			playUi('tab');
		}
		aimed = null;
		wanted = id;
		try {
			localStorage.setItem(STORAGE_KEY, id);
		} catch {
			// Le choix durera le temps de la page.
		}
	}

	const lenses = $derived(/** @type {string[]} */ (data?.lenses ?? []));
	const lens = $derived(wanted && lenses.includes(wanted) ? wanted : (lenses[0] ?? 'acces'));
	const isOverview = $derived(lens === 'tout');
	/**
	 * Les machines ouvertes : leurs services se déploient à côté d'elles, à droite en Entrant (ce qui arrive
	 * va vers eux), à gauche en Sortant. Relus au rythme de `ZOOM_POLL_MS` tant qu'elles restent ouvertes.
	 */
	let zooms = $state(/** @type {(import('./zoom.js').Zoom & { ip: string })[]} */ ([]));
	const ZOOM_POLL_MS = 10000;
	/**
	 * La place d'un service, son écart compris, en rem : assez d'air entre deux blocs pour que les liens
	 * vers la colonne suivante passent et se voient.
	 */
	const ZOOM_ROW_REM = 4;
	let stageHeight = $state(0);
	let stageWidth = $state(0);
	/** La largeur d'une colonne, en rem, sous laquelle le chemin vers la machine laisse la place aux services. */
	const ZOOM_COLUMN_REM = 11;
	const zoomColumns = $derived.by(() => {
		if (!stageWidth) return 0;
		const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
		return Math.floor(stageWidth / (ZOOM_COLUMN_REM * rem));
	});
	const zoomRoom = $derived.by(() => {
		if (!stageHeight) return Infinity;
		const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
		return Math.max(3, Math.floor(stageHeight / (ZOOM_ROW_REM * rem)));
	});
	/** Les adresses seules : chaque relevé remplace `zooms`, il ne doit pas relancer le suivant. */
	const zoomIps = $derived(zooms.map((zoom) => zoom.ip).join(' '));
	/** Refusé (de l'extérieur, la liste des conteneurs reste fermée) : plus de bouton. */
	let zoomDenied = $state(false);
	$effect(() => {
		const ips = zoomIps.split(' ').filter(Boolean);
		if (!ips.length) return;
		const controller = new AbortController();
		/** @param {string} ip */
		const load = async (ip) => {
			try {
				const response = await fetch(`/api/flow/zoom?ip=${encodeURIComponent(ip)}`, {
					signal: controller.signal
				});
				if (response.status === 403) {
					zoomDenied = true;
					zooms = [];
					return;
				}
				if (!response.ok) return;
				const { rows, more } = await response.json();
				zooms = zooms.map((zoom) =>
					zoom.ip === ip ? { ...zoom, rows, more, loaded: true } : zoom
				);
			} catch {
				// Une machine muette garde ses derniers chiffres ; le prochain relevé réessaie.
			}
		};
		const loadAll = () => ips.forEach(load);
		loadAll();
		const timer = setInterval(loadAll, ZOOM_POLL_MS);
		return () => {
			controller.abort();
			clearInterval(timer);
		};
	});
	/** Le bouton de zoom : sur une machine connue, dans les vues où il a un sens. @param {any} node */
	const zoomOn = (node) => !zoomDenied && ZOOM_LENSES.includes(lens) && zoomable(node);
	/** @param {any} node */
	const opening = (node) => ({ id: node.id, ip: node.ip, rows: [], more: 0, loaded: false });
	/**
	 * Ouvre ou referme une machine. La cartouche glisse de sa place au bord de la carte, le reste du flux
	 * s'efface en fondu (View Transitions) ; sans elles, ou sans animations, le changement est immédiat.
	 * @param {any} node
	 */
	function toggleZoom(node) {
		const open = isOpen(node.id);
		const others = zooms.filter((zoom) => zoom.id !== node.id);
		changeZooms(open ? others : [...others, opening(node)]);
	}
	/** @param {typeof zooms} next */
	function changeZooms(next) {
		const still =
			!document.startViewTransition ||
			matchMedia('(prefers-reduced-motion: reduce)').matches ||
			!!stage?.closest('.still, .light');
		if (still) {
			zooms = next;
			return;
		}
		const before = zooms;
		const transition = document.startViewTransition(async () => {
			zooms = next;
			await tick();
		});
		// Sautée par une autre transition, ou retenue faute d'image à dessiner (onglet en arrière-plan) : le
		// changement s'applique quand même, sans animation.
		transition.ready.catch(() => {});
		const apply = () => {
			if (zooms === before) zooms = next;
		};
		transition.finished.finally(apply);
		setTimeout(apply, 300);
	}
	/** La seconde ligne d'un bloc. @param {any} node */
	const subOf = (node) =>
		node.state === 'down' ? t('HORS LIGNE') : [node.sub, node.total].filter(Boolean).join(' · ');
	/** Le nom qui fait glisser un bloc d'une place à l'autre pendant la transition. @param {string} id */
	const glide = (id) => `view-transition-name:flow-${uid}-${id.replace(/[^\w-]/g, '_')}`;

	const allLinks = $derived(
		/** @type {any[]} */ (throughBox(data?.nodes ?? [], data?.links ?? []))
	);
	const lensView = $derived(
		isOverview
			? overview(data?.nodes ?? [], allLinks)
			: { nodes: data?.nodes ?? [], links: lensLinks(allLinks, lens) }
	);
	const lensColumns = $derived(layoutColumns(lensView.nodes, lensView.links));
	/** Les machines ouvertes que cette vue montre : seules celles qu'on a ouvertes, jamais d'elles-mêmes. */
	const openZooms = $derived(
		ZOOM_LENSES.includes(lens)
			? zooms.filter((zoom) => lensView.nodes.some((/** @type {any} */ n) => n.id === zoom.id))
			: []
	);
	const zoomOpen = $derived(openZooms.length > 0);
	/** @param {string} id */
	const isOpen = (id) => openZooms.some((zoom) => zoom.id === id);
	const zoomed = $derived(
		zoomOpen
			? zoomGraph(
					lensView,
					openZooms,
					lens === 'sortant' ? 'in' : 'out',
					formatRate,
					zoomRoom,
					zoomColumns,
					lensColumns
				)
			: null
	);
	const view = $derived(zoomed ?? lensView);
	/** Hôtes explicitement dépliés (repliés en mode macro par défaut quand ils ont ≥ 2 invités). */
	let expandedHosts = $state(/** @type {Set<string>} */ (new Set()));
	/** @param {string} id */
	function toggleHost(id) {
		const next = new Set(expandedHosts);
		if (next.has(id)) next.delete(id);
		else next.add(id);
		expandedHosts = next;
	}
	/** Familles de flux masquées depuis la légende cliquable (clé = nom affiché, ex. « requêtes »). */
	let hiddenKinds = $state(/** @type {Set<string>} */ (new Set()));
	/** @param {string} name */
	function toggleKind(name) {
		const next = new Set(hiddenKinds);
		if (next.has(name)) next.delete(name);
		else next.add(name);
		hiddenKinds = next;
	}

	/** La vue d'ensemble : colonnes fixes, hôtes en cadres, liens regroupés. */
	const arranged = $derived(isOverview ? overviewLayout(lensView.nodes, lensView.links) : null);
	const baseLinks = $derived(/** @type {any[]} */ (arranged?.links ?? view.links));
	const nodesById = $derived(new Map(view.nodes.map((/** @type {any} */ n) => [n.id, n])));
	const usedKinds = $derived([...new Set(baseLinks.map((/** @type {any} */ l) => l.kind))]);
	const legend = $derived(
		[...new Map(usedKinds.map((kind) => [KINDS[kind]?.name, KINDS[kind]])).values()].filter(Boolean)
	);
	const filteredLinks = $derived(
		hiddenKinds.size
			? baseLinks.filter((/** @type {any} */ l) => !hiddenKinds.has(kindOf(l.kind).name))
			: baseLinks
	);
	const folded = $derived.by(() => {
		if (zoomed) {
			return {
				columns: zoomed.columns,
				roles: /** @type {string[] | undefined} */ (undefined),
				frames: /** @type {Map<string, string[]>} */ (new Map()),
				collapsed: /** @type {Set<string>} */ (new Set()),
				links: filteredLinks
			};
		}
		return foldHostFrames(
			{
				nodes: view.nodes,
				links: filteredLinks,
				columns: arranged?.columns ?? layoutColumns(view.nodes, filteredLinks),
				roles: arranged?.roles,
				frames: arranged?.frames
			},
			expandedHosts
		);
	});
	const links = $derived(folded.links);
	const columns = $derived(folded.columns);
	const frames = $derived(folded.frames);
	const collapsed = $derived(folded.collapsed);
	/** @param {string | undefined} role */
	const roleTitle = (role) =>
		({
			origines: t('ORIGINES'),
			reseau: t('RÉSEAU'),
			entree: t('ENTRÉE'),
			machines: t('MACHINES'),
			stockage: t('STOCKAGE')
		})[role ?? ''] ?? '';

	/** @type {HTMLElement | undefined} */
	let stage = $state();
	/** Colonnes en quinconce, par leur contenu : une autre vue n'en hérite pas. */
	let staggered = $state(/** @type {string[]} */ ([]));
	/** @param {string[]} column */
	const isStaggered = (column) => staggered.includes(column.join('|'));
	const hasMacro = (/** @type {string[]} */ column) => column.some((id) => collapsed.has(id));
	/**
	 * Une colonne en quinconce prend deux parts de largeur ; une colonne avec un hôte replié en mode macro
	 * (puces sur 2 colonnes) prend 1,45 part jusqu'à 19 rem pour garder les noms d'invités lisibles.
	 */
	const columnTracks = $derived.by(() => {
		const doubled = columns.filter(isStaggered).length;
		const weights = columns.map((column) =>
			isStaggered(column) ? 2 : hasMacro(column) ? 1.45 : 1
		);
		const totalWeight = weights.reduce((sum, w) => sum + w, 0) || 1;
		const share = `(100cqw - ${columns.length - 1} * var(--col-gap) - ${doubled} * 1.5rem) / ${totalWeight}`;
		return columns
			.map((column) =>
				isStaggered(column)
					? `minmax(0, min(27.5rem, 2 * ${share} + 1.5rem))`
					: hasMacro(column)
						? `minmax(0, min(19rem, 1.45 * ${share}))`
						: `minmax(0, min(13rem, ${share}))`
			)
			.join(' ');
	});
	/** @type {any[]} */
	let traced = $state([]);

	/** Bloc survolé, et bloc épinglé par un clic, ici ou dans Topologie : on vise ainsi au doigt et au clavier. */
	let hovered = $state(/** @type {string | null} */ (null));
	let localPinned = $state(/** @type {string | null} */ (null));
	const pinned = $derived(nodePick ? picked : localPinned);
	/** @param {string} id */
	function togglePin(id) {
		if (nodePick) nodePick.toggle(id);
		else localPinned = localPinned === id ? null : id;
	}
	function clearPin() {
		if (nodePick) nodePick.clear();
		localPinned = null;
	}
	/** @param {any} one @param {any} other */
	const sameLink = (one, other) =>
		one.from === other.from && one.to === other.to && one.kind === other.kind;
	/** Trait survolé, et où se trouve le pointeur dans la scène. */
	let aimed = $state(/** @type {{ route: any, x: number, y: number } | null} */ (null));
	/** Un bloc survolé passe avant un trait, et un trait survolé avant le bloc épinglé. */
	const focus = $derived(hovered ?? (!aimed && pinned && nodesById.has(pinned) ? pinned : null));
	// Relu à chaque relevé : un trait retombé à zéro perd son infobulle, même sous le pointeur.
	const aimedRoute = $derived.by(() => {
		const target = aimed?.route;
		if (focus || !target) return null;
		return traced.find((route) => route.rate && sameLink(route, target)) ?? null;
	});
	const activePath = $derived.by(() => {
		if (aimedRoute) {
			return {
				nodes: new Set([aimedRoute.from, aimedRoute.to]),
				links: new Set([aimedRoute])
			};
		}
		return flowPath(focus, links, frames);
	});
	const lit = $derived(activePath?.nodes ?? null);
	/** Un lien (ou son rameau) appartient à la chaîne active. @param {any} link */
	const isLit = (link) => {
		if (aimedRoute) return sameLink(link, aimedRoute);
		if (!activePath) return true;
		for (const active of activePath.links) {
			if (sameLink(link, active)) return true;
		}
		return (
			!!focus &&
			(link.from === focus ||
				link.to === focus ||
				!!link.twigs?.some((/** @type {any} */ twig) => twig.to === focus))
		);
	};
	/** @param {any} route */
	const isFaint = (route) => isOverview && !!kindOf(route.kind).faint && !(focus && isLit(route));

	/**
	 * @param {PointerEvent} event
	 * @param {any} route
	 */
	function aim(event, route) {
		if (!stage) return;
		const box = stage.getBoundingClientRect();
		const scale = box.width / stage.offsetWidth || 1;
		aimed = { route, x: (event.clientX - box.left) / scale, y: (event.clientY - box.top) / scale };
	}
	const tip = $derived.by(() => {
		if (!aimed || !aimedRoute || !stage) return null;
		const route = aimedRoute;
		const { x, y } = aimed;
		const nameOf = (/** @type {string} */ id) => /** @type {any} */ (nodesById.get(id))?.name ?? id;
		return {
			path: `${nameOf(route.from)} → ${nameOf(route.to)}`,
			detail: linkTip(route, kindOf(route.kind).name),
			// Vers l'intérieur de la scène : le bord la couperait.
			style: `left:${x}px;top:${y}px;--tip-x:${x > stage.offsetWidth / 2 ? '-100%' : '0'};--tip-y:${y < stage.offsetHeight / 3 ? '0.8rem' : 'calc(-100% - 0.8rem)'}`
		};
	});

	/** Les blocs de la scène : un libellé ne passe jamais dessous. @type {import('./route.js').Rect[]} */
	let boxes = $state([]);

	// La vue d'ensemble garde ses libellés pour le bloc visé : tous à la fois, ils se chevauchent.
	const routes = $derived(
		separateLabels(
			traced.map((route) =>
				isOverview && !(focus && isLit(route)) ? { ...route, text: '' } : route
			),
			boxes
		)
	);

	/** Les traits partent des vrais bords des blocs, quelle que soit la taille de la carte. */
	function measure() {
		if (!stage) return;
		const origin = stage.getBoundingClientRect();
		// Les tracés vivent dans le repère de la scène, même si une carte est agrandie autour d'elle.
		const scale = origin.width / stage.offsetWidth || 1;
		/** @type {Record<string, import('./route.js').Rect>} */
		const rects = {};
		for (const element of stage.querySelectorAll('[data-port]')) {
			const box = element.getBoundingClientRect();
			rects[/** @type {HTMLElement} */ (element).dataset.port ?? ''] = {
				left: (box.left - origin.left) / scale,
				right: (box.right - origin.left) / scale,
				top: (box.top - origin.top) / scale,
				bottom: (box.bottom - origin.top) / scale
			};
		}
		const height = stage.offsetHeight;
		const main = traceLinks(rects, links, QUIET, height, { style: 'pcb' });
		// Un tronc se ramifie à l'entrée de son cadre, vers chacun des blocs qu'il dessert.
		const forks = main.flatMap((trunk) =>
			trunk.twigs?.length
				? traceLinks(
						{
							...rects,
							[trunk.from]: {
								left: trunk.endX - 1,
								right: trunk.endX,
								top: trunk.endY,
								bottom: trunk.endY
							}
						},
						trunk.twigs,
						QUIET,
						height,
						{ style: 'pcb' }
					)
				: []
		);
		traced = [...main, ...forks];
		boxes = Object.values(rects);
		stagger();
	}

	/** Une colonne trop haute se dédouble ; le changement remesure la scène (l'effet ci-dessous). */
	function stagger() {
		if (!stage) return;
		const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
		const chosen = staggerColumns(
			[...stage.querySelectorAll(':scope > .column')].map((column) => {
				const blocks = /** @type {HTMLElement[]} */ ([...column.querySelectorAll('.node')]);
				return {
					count: blocks.length,
					block: Math.max(0, ...blocks.map((block) => block.offsetHeight))
				};
			}),
			{
				// Les titres des colonnes prennent le haut.
				height: stage.clientHeight - (arranged ? TITLE_REM * rem : 0),
				width: stage.clientWidth,
				gap: 0.25 * rem,
				columnGap: parseFloat(getComputedStyle(stage).columnGap) || 0,
				narrowest: 8 * rem
			}
		);
		const next = columns.filter((_, c) => chosen.has(c)).map((column) => column.join('|'));
		if (next.join() !== staggered.join()) staggered = next;
	}

	/** Les invités qu'il faut à un cadre pour passer en quinconce : en dessous, il y gagne peu. */
	const STAGGER_FRAME = 3;
	/**
	 * La place d'un invité dans son cadre, en quinconce.
	 * @param {string[]} column
	 * @param {number} j
	 * @param {number} count
	 */
	function guestStyle(column, j, count) {
		if (!isStaggered(column)) return undefined;
		return count >= STAGGER_FRAME
			? `grid-column:${(j % 2) + 1};grid-row:${j + 2} / span 2`
			: `grid-column:1/-1;grid-row:${2 + 2 * j} / span 2`;
	}
	/** La hauteur des titres de colonnes, dans la vue d'ensemble. */
	const TITLE_REM = 1.1;
	/**
	 * La place d'un bloc dans sa colonne. Un cadre prend toute la largeur, une rangée pour son titre et une
	 * par invité. En quinconce, les rangées sont des demi-blocs : les invités d'un grand cadre se décalent,
	 * ceux d'un petit restent l'un sous l'autre.
	 * @param {string[]} column
	 * @param {number} i
	 */
	function slotStyle(column, i) {
		const stagger = isStaggered(column);
		const id = column[i];
		const guests = frames.get(id);
		if (guests) {
			if (!guests.length) return 'grid-column:1/-1;grid-row:span 1';
			if (collapsed.has(id)) {
				const chipRows = Math.ceil(guests.length / 2);
				const rows = stagger
					? Math.max(2, 1 + chipRows)
					: Math.max(2, 1 + Math.ceil(chipRows * 0.7));
				return `grid-column:1/-1;grid-row:span ${rows}`;
			}
			const g = guests.length;
			const rows = stagger ? Math.max(2, 1 + (g >= STAGGER_FRAME ? g + 1 : 2 * g)) : 1 + g;
			return `grid-column:1/-1;grid-row:span ${rows}`;
		}
		if (!stagger) return undefined;
		return column.some((item) => frames.has(item))
			? 'grid-column:1/-1;grid-row:span 2'
			: `grid-column:${(i % 2) + 1};grid-row:${i + 1} / span 2`;
	}

	// Les données, la vue et le repli d'hôtes changent les blocs et leurs liens : on remesure.
	$effect(() => {
		void links;
		void columns;
		void staggered;
		void expandedHosts;
		if (!stage) return;
		tick().then(measure);
		const observer = new ResizeObserver(measure);
		observer.observe(stage);
		return () => observer.disconnect();
	});

	/** @param {string} kind */
	const kindOf = (kind) => KINDS[kind] ?? KINDS.other;
	/** @param {any} node */
	const nodeColor = (node) =>
		node.state === 'down'
			? 'var(--color-red)'
			: node.state === 'off' || node.unwatched
				? 'var(--color-label)'
				: (NODE_COLORS[node.kind] ?? 'var(--color-line)');
	const uid = $props.id();
	/** @param {number} i */
	const motionName = (i) => `packet-${uid}-${i}`;
	const packetStyle = $derived(
		keyframesStyle(
			routes.map((route, i) =>
				route.packets.count || route.packetsBack.count
					? motionKeyframes(motionName(i), route.d)
					: ''
			)
		)
	);
	const anyMeasured = $derived(links.some((/** @type {any} */ l) => l.rate != null));
	/** Ce que dit l'épaisseur d'un trait, et où trouver les chiffres. */
	const legendNote = $derived(
		[
			anyMeasured
				? isOverview
					? t('épaisseur = mesuré · chiffres au survol')
					: t('chiffre et épaisseur = mesuré')
				: '',
			isOverview && links.some((link) => link.count) ? t('×N = liens regroupés') : '',
			isOverview && links.some((link) => kindOf(link.kind).faint) ? t('pâle = secondaire') : '',
			t('trait fin = non mesuré'),
			data?.detected ? t('détecté, non enregistré') : ''
		]
			.filter(Boolean)
			.join(' · ')
	);

	/** La détection du graphe commun, la même que sur Topologie : seulement si la config peut s'écrire. */
	const detection = /** @type {{ enabled: boolean } | undefined} */ (getContext(TOPOLOGY_DETECT));
</script>

{#snippet block(/** @type {string} */ id, /** @type {boolean} */ head)}
	{@const node = /** @type {any} */ (nodesById.get(id))}
	<button
		type="button"
		class="node"
		class:head
		class:tabbed={!head && !!subOf(node)}
		class:can-zoom={zoomOn(node)}
		class:off={node.state === 'down'}
		class:unwatched={node.unwatched}
		class:dim={lit && !lit.has(id)}
		data-port={head ? undefined : id}
		data-search
		style="--c:{nodeColor(node)};--halo:{nodeColor(node)};--signs:{subOf(node).length};{glide(id)}"
		title={node.detail}
		aria-pressed={pinned === id}
		aria-label={t('{name} : montrer ses liens', { name: node.name })}
		onpointerenter={(event) => {
			if (event.pointerType === 'mouse') hovered = id;
		}}
		onpointerleave={() => (hovered = null)}
		onclick={() => togglePin(id)}
	>
		{#if options.logos && !node.note}
			<ServiceLogo id={logoOf(node, KIND_LOGOS[node.kind])} />
		{/if}
		<!-- Trop longs pour le bloc : ils défilent au survol de la carte. -->
		<span class="text">
			<b class="cw-clip" use:autoScroll={node.name}><span>{node.name}</span></b>
			{#if subOf(node)}
				<span class="sub cw-clip" use:autoScroll={subOf(node)}><span>{subOf(node)}</span></span>
			{/if}
		</span>
	</button>
	{#if zoomOn(node)}
		<button
			type="button"
			class="zoom font-mono"
			class:inline={head}
			aria-expanded={isOpen(id)}
			aria-label={isOpen(id)
				? t('Refermer les services de {name}', { name: node.name })
				: t('Ouvrir les services de {name}', { name: node.name })}
			title={isOpen(id) ? t('Refermer') : t('Ses services et leurs débits')}
			onclick={(e) => {
				e.stopPropagation();
				toggleZoom(node);
			}}>{isOpen(id) === (lens === 'sortant') ? '▸' : '◂'}</button
		>
	{/if}
{/snippet}

<!-- Comme sur Topologie : la détection, au survol de la carte, pour compléter le graphe commun. -->
{#snippet tagAction()}
	{#if detection?.enabled}
		<button
			type="button"
			class="detect cw-card-action"
			popovertarget="edit-topology"
			title={t('Détecter')}
			aria-label={t(
				'Détecter : ce que les sources connaissent et que le YAML ne décrit pas encore'
			)}>{t('DÉTECTER')}</button
		>
	{/if}
{/snippet}

<Panel
	tag={t('FLUX//{lens}', { lens: LENS_TITLES[lens] ?? t('RÉSEAU') })}
	{status}
	hasData={!!data}
	{tabs}
	{tagAction}
>
	{#snippet tagMenu(/** @type {boolean} */ bare)}
		{#if lenses.length > 1}
			<ViewMenu
				id="flow-lenses"
				label={bare
					? (LENS_TITLES[lens] ?? lens)
					: t('FLUX//{lens}', { lens: LENS_TITLES[lens] ?? t('RÉSEAU') })}
				title={t('Vue du flux')}
				views={lenses.map((id) => ({ id, label: LENS_TITLES[id] ?? id }))}
				current={lens}
				onselect={choose}
			/>
		{:else if !bare}
			<span class="cw-tag">{t('FLUX//{lens}', { lens: LENS_TITLES[lens] ?? t('RÉSEAU') })}</span>
		{/if}
	{/snippet}
	{#snippet aside()}
		{#if lenses.length > 1}
			<div class="views-wide cw-chain justify-end" role="group" aria-label={t('Vue du flux')}>
				{#each lenses as id (id)}
					<button
						type="button"
						class="cw-chain-item"
						aria-pressed={lens === id}
						onclick={() => choose(id)}>{LENS_TITLES[id] ?? id}</button
					>
				{/each}
			</div>
		{/if}
	{/snippet}

	{#if !data.nodes?.length}
		<p class="m-0 py-2 font-mono text-data text-label">
			{t('Rien à dessiner : déclare')} <code>topology.nodes</code>
			{t('dans ta config, ou lance DÉTECTER (au survol de cette carte).')}
		</p>
	{:else}
		<!-- Un clic dans le vide relâche le bloc choisi ; au clavier, Échap (qui referme d'abord le zoom). -->
		<!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
		<div
			class="flx"
			use:holdNodePick={nodePick}
			onkeydown={(event) => {
				if (event.key !== 'Escape') return;
				if (zoomOpen) {
					const shut = new Set(openZooms.map((zoom) => zoom.id));
					changeZooms(zooms.filter((zoom) => !shut.has(zoom.id)));
				} else clearPin();
			}}
			onclick={(event) => {
				if (!(/** @type {HTMLElement} */ (event.target).closest('button, a'))) clearPin();
			}}
		>
			<div class="scroller">
				<div
					class="stage"
					bind:this={stage}
					bind:clientHeight={stageHeight}
					bind:clientWidth={stageWidth}
					style="grid-template-columns:{columnTracks}"
				>
					<svg aria-hidden="true">
						{#each routes as route, i (i)}
							{@const stroke = route.down ? 'var(--color-red)' : kindOf(route.kind).color}
							{@const dim = !isLit(route)}
							<path
								d={route.d}
								fill="none"
								{stroke}
								stroke-width={route.width.toFixed(1)}
								stroke-opacity={route.down ? 0.9 : route.measured ? 0.55 : 0.72}
								stroke-dasharray={route.down ? '3 5' : kindOf(route.kind).dash}
								class:faint={isFaint(route)}
								class:dim
							/>
							{#if route.startX != null && route.endX != null}
								<circle
									cx={route.startX.toFixed(1)}
									cy={route.startY.toFixed(1)}
									r="2.2"
									fill={stroke}
									class:faint={isFaint(route)}
									class:dim
								/>
								<circle
									cx={route.endX.toFixed(1)}
									cy={route.endY.toFixed(1)}
									r="2.2"
									fill={stroke}
									class:faint={isFaint(route)}
									class:dim
								/>
							{/if}
						{/each}
						{#each traced.filter((item) => item.rate) as route, i (i)}
							<!-- svelte-ignore a11y_no_static_element_interactions -->
							<path
								class="hit"
								d={route.d}
								fill="none"
								stroke="transparent"
								stroke-width={Math.max(14, route.width + 8)}
								onpointerenter={(event) => aim(event, route)}
								onpointermove={(event) => aim(event, route)}
								onpointerleave={() => (aimed = null)}
							/>
						{/each}
						{#each routes as route, i (i)}
							{#if route.text}
								<text class="rate" x={route.x.toFixed(1)} y={route.y.toFixed(1)}>{route.text}</text>
							{/if}
							{#if route.count}
								<text
									class="rate"
									x={(route.endX - 14).toFixed(1)}
									y={(route.endY - route.width / 2 - 4).toFixed(1)}>×{route.count}</text
								>
							{/if}
						{/each}
					</svg>

					{@html packetStyle}
					{#each routes as route, i (i)}
						{#each { length: route.packets.count } as _, p (p)}
							<span
								class="packet"
								class:small={route.packets.small}
								class:dim={!isLit(route) || isFaint(route)}
								aria-hidden="true"
								style="--motion:{motionName(i)};--pc:{kindOf(route.kind)
									.color};animation-duration:{route.packets.seconds.toFixed(2)}s;animation-delay:{(
									(p / route.packets.count) *
									route.packets.seconds
								).toFixed(2)}s"
							></span>
						{/each}
						{#each { length: route.packetsBack.count } as _, p (p)}
							<span
								class="packet back"
								class:small={route.packetsBack.small}
								class:dim={!isLit(route) || isFaint(route)}
								aria-hidden="true"
								style="--motion:{motionName(i)};--pc:{kindOf(route.kind)
									.color};animation-duration:{route.packetsBack.seconds.toFixed(
									2
								)}s;animation-delay:{(
									(p / route.packetsBack.count) *
									route.packetsBack.seconds
								).toFixed(2)}s"
							></span>
						{/each}
					{/each}

					{#if tip}
						<div class="tip font-mono" style={tip.style}>
							<b>{tip.path}</b>
							<span>{tip.detail}</span>
						</div>
					{/if}

					{#each columns as column, c (c)}
						<div class="column" class:stagger={isStaggered(column)} class:titled={!!arranged}>
							{#if arranged}
								<span class="coltitle font-mono">{roleTitle(arranged.roles[c])}</span>
							{/if}
							{#each column as id, i (id)}
								{@const guests = frames.get(id)}
								{#if guests}
									{@const host = /** @type {any} */ (nodesById.get(id))}
									{@const isCollapsed = collapsed.has(id)}
									{@const canFold = guests.length >= 2}
									<!-- Un hôte et ses invités : en mode macro, les invités deviennent des puces cliquables. -->
									<div
										class="frame"
										class:compact={!guests.length}
										class:macro={isCollapsed}
										class:down={host.state === 'down'}
										class:dim={lit && !lit.has(id)}
										data-port={id}
										style="--c:{nodeColor(host)};{slotStyle(column, i)}"
									>
										<div class="frame-head">
											{@render block(id, true)}
											{#if canFold}
												<button
													type="button"
													class="fold font-mono"
													aria-expanded={!isCollapsed}
													aria-label={isCollapsed
														? t('Déplier {name}', { name: host.name })
														: t('Replier {name}', { name: host.name })}
													onclick={(e) => {
														e.stopPropagation();
														toggleHost(id);
													}}>{isCollapsed ? `${t('DÉPLIER')} ▾` : `${t('REPLIER')} ▴`}</button
												>
											{/if}
										</div>
										{#if isCollapsed}
											<div class="chips">
												{#each guests as guest (guest)}
													{@const gNode = /** @type {any} */ (nodesById.get(guest))}
													{#if gNode}
														<button
															type="button"
															class="chip font-mono"
															class:off={gNode.state === 'down'}
															class:dim={lit && !lit.has(guest)}
															style="--gc:{nodeColor(gNode)}"
															aria-pressed={pinned === guest}
															title={[gNode.name, subOf(gNode), gNode.detail]
																.filter(Boolean)
																.join(' · ')}
															data-search
															onpointerenter={(event) => {
																if (event.pointerType === 'mouse') hovered = guest;
															}}
															onpointerleave={() => (hovered = null)}
															onclick={() => togglePin(guest)}
														>
															<span class="chip-name">{gNode.name}</span>
															{#if subOf(gNode)}
																<span class="chip-sub">{subOf(gNode)}</span>
															{/if}
														</button>
													{/if}
												{/each}
											</div>
										{:else}
											{#each guests as guest, j (guest)}
												<div class="slot" style={guestStyle(column, j, guests.length)}>
													{@render block(guest, false)}
												</div>
											{/each}
										{/if}
									</div>
								{:else}
									<div class="slot" style={slotStyle(column, i)}>{@render block(id, false)}</div>
								{/if}
							{/each}
						</div>
					{/each}
				</div>
			</div>

			<div class="legend font-mono">
				{#each legend as kind (kind.name)}
					<button
						type="button"
						class="legend-btn"
						class:faint={isOverview && kind.faint}
						class:off={hiddenKinds.has(kind.name)}
						aria-pressed={!hiddenKinds.has(kind.name)}
						title={hiddenKinds.has(kind.name)
							? t('Afficher {name}', { name: kind.name })
							: t('Masquer {name}', { name: kind.name })}
						onclick={() => toggleKind(kind.name)}
					>
						<i
							style="border-top:{kind.thick ? 4 : 2}px {kind.dash
								? 'dashed'
								: 'solid'} {kind.color}"
						></i>{kind.name}
					</button>
				{/each}
				{#if pinned && nodesById.has(pinned)}
					<button type="button" class="focus-clear" onclick={clearPin}>
						{/** @type {any} */ (nodesById.get(pinned))?.name} ✕
					</button>
				{/if}
				<span class="legend-note">{legendNote}</span>
			</div>
		</div>
	{/if}
</Panel>

<style>
	/* Comme sur Topologie : visible au survol de la carte, au clavier, ou au doigt. */
	.detect {
		opacity: 0;
		transition: opacity 0.15s;
	}
	:global(.cw-panel:hover) .detect,
	:global(.cw-panel:focus-within) .detect {
		opacity: 1;
	}
	@media (hover: none) {
		.detect {
			opacity: 1;
		}
	}
	.flx {
		flex: 1;
		/* Quatre lignes de blocs, sans sous-titre ni légende : en dessous, la carte les couperait. */
		min-height: 7.6rem;
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		container-type: size;
	}
	/* Sur téléphone, le schéma garde sa lisibilité et défile dans sa carte. */
	.scroller {
		flex: 1;
		min-height: 0;
		display: flex;
		overflow: auto;
	}
	.stage {
		position: relative;
		flex: 1;
		min-width: 34rem;
		padding-inline: 0.25rem;
		box-sizing: border-box;
		display: grid;
		justify-content: space-between;
		--col-gap: 3rem;
		column-gap: var(--col-gap);
		overflow: hidden;
	}
	svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		overflow: visible;
		pointer-events: none;
	}
	path,
	circle {
		transition: opacity 0.12s;
	}
	/* Le secondaire de la vue d'ensemble : pâle, jusqu'au survol d'un de ses blocs. */
	path.faint,
	circle.faint {
		opacity: 0.3;
	}
	path.dim,
	circle.dim {
		opacity: 0.08;
	}
	/* Seuls les traits mesurés en ont une : un peu plus large qu'eux, pour ne pas viser au pixel près. */
	.hit {
		pointer-events: stroke;
	}
	.tip {
		position: absolute;
		z-index: 5;
		display: flex;
		flex-direction: column;
		gap: 0.1rem;
		padding: 0.25rem 0.5rem;
		border: 1px solid var(--color-line);
		background: #000;
		color: var(--color-bright);
		font-size: 0.68rem;
		white-space: nowrap;
		pointer-events: none;
		transform: translate(var(--tip-x), var(--tip-y));
	}
	.tip b {
		font-weight: 700;
	}
	.tip span {
		color: var(--color-label);
	}
	.packet.dim {
		visibility: hidden;
	}
	.packet.back {
		animation-direction: reverse;
	}
	.rate {
		font-family: var(--font-mono);
		font-size: 0.68rem;
		font-weight: 700;
		fill: var(--color-bright);
		text-anchor: middle;
		paint-order: stroke;
		stroke: #05050a;
		stroke-width: 3px;
	}
	.packet {
		position: absolute;
		top: 0;
		left: 0;
		z-index: 2;
		pointer-events: none;
		width: 6px;
		height: 6px;
		background: var(--pc);
		box-shadow: var(
			--no-glow,
			0 0 calc(7px * var(--glow))
				color-mix(in srgb, var(--pc) min(100%, 100% * var(--glow)), transparent)
		);
		opacity: 0;
		translate: -50% -50%;
		animation-name: var(--motion), packet-fade;
		animation-timing-function: linear;
		animation-iteration-count: infinite;
	}
	.packet.small {
		width: 4px;
		height: 4px;
		box-shadow: var(
			--no-glow,
			0 0 calc(4px * var(--glow))
				color-mix(in srgb, var(--pc) min(100%, 100% * var(--glow)), transparent)
		);
	}
	@keyframes packet-fade {
		0%,
		100% {
			opacity: 0;
		}
		8%,
		92% {
			opacity: 1;
		}
	}
	/* La colonne laisse passer le pointeur : un trait qui la traverse reste survolable. */
	.column {
		position: relative;
		z-index: 3;
		pointer-events: none;
		display: grid;
		grid-auto-rows: minmax(1.7rem, 1fr);
		align-items: center;
		gap: 0.25rem;
		min-height: 0;
		min-width: 0;
	}
	/* Trop de blocs pour la hauteur : deux rangs en quinconce, les liens du second passent entre ceux du premier. */
	.column.stagger {
		grid-template-columns: 1fr 1fr;
		/* Deux rangées par bloc : assez pour un bloc à deux lignes, sans qu'il chevauche son voisin. */
		grid-auto-rows: minmax(1rem, 1fr);
		column-gap: 1.5rem;
	}
	/* Vue d'ensemble : chaque colonne dit son rôle. */
	.column.titled {
		padding-top: 1.1rem;
	}
	.coltitle {
		position: absolute;
		top: 0;
		left: 0;
		color: var(--color-label);
		font-size: 0.62rem;
		letter-spacing: 0.28em;
		white-space: nowrap;
	}
	/*
	 * Un hôte et ses invités : un cadre sur autant de rangées que de blocs, celles de sa colonne. Fond
	 * transparent : les traits vers les invités se voient à travers. La marge de gauche reçoit les
	 * ramifications d'un tronc.
	 */
	.frame {
		align-self: stretch;
		display: grid;
		grid-template-rows: subgrid;
		grid-template-columns: subgrid;
		align-items: center;
		min-width: 0;
		padding: 0 0.35rem 0.15rem 1.6rem;
		border: 1px solid color-mix(in srgb, var(--c) 55%, transparent);
		background: color-mix(in srgb, var(--c) 5%, transparent);
		transition: opacity 0.12s;
	}
	.frame.compact {
		align-self: center;
		display: flex;
		padding: 0.25rem 0.5rem;
	}
	.frame.compact .frame-head {
		margin-left: 0;
		width: 100%;
	}
	.frame.macro {
		display: flex;
		flex-direction: column;
		align-items: stretch;
		gap: 0.35rem;
		padding: 0.3rem 0.45rem 0.45rem;
		background: color-mix(in srgb, var(--c) 6%, rgb(6 7 12 / 0.85));
		container-type: inline-size;
	}
	.frame.macro .frame-head {
		margin-left: 0;
		padding-bottom: 0.25rem;
		border-bottom: 1px solid color-mix(in srgb, var(--color-line) 75%, transparent);
	}
	.frame.dim {
		opacity: 0.28;
	}
	.frame.down {
		border-style: dashed;
	}
	.frame-head {
		grid-column: 1 / -1;
		display: flex;
		align-items: center;
		gap: 0.35rem;
		min-width: 0;
		margin-left: -1.3rem;
	}
	.fold {
		flex: none;
		pointer-events: auto;
		padding: 0.14rem 0.42rem;
		border: 1px solid color-mix(in srgb, var(--acc) 75%, transparent);
		background: color-mix(in srgb, var(--acc) 14%, #000);
		color: var(--acc);
		font-size: 0.58rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		white-space: nowrap;
	}
	.fold:hover {
		background: var(--acc-fill);
		color: #000;
	}
	.chips {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.3rem;
		pointer-events: auto;
	}
	@container (max-width: 12.5rem) {
		.chips {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	.chip {
		display: flex;
		flex-direction: column;
		gap: 0.05rem;
		min-width: 0;
		padding: 0.24rem 0.38rem 0.24rem 0.45rem;
		border: 1px solid var(--color-line);
		border-left: 2.5px solid var(--gc, var(--acc));
		background: rgb(10 12 18 / 0.9);
		text-align: left;
		transition:
			opacity 0.12s,
			border-color 0.12s,
			background 0.12s;
	}
	.chip:hover,
	.chip[aria-pressed='true'] {
		border-color: var(--acc);
		background: color-mix(in srgb, var(--acc) 14%, #000);
	}
	.chip.off {
		border-left-color: var(--color-red);
	}
	.chip.dim {
		opacity: 0.25;
	}
	.chip-name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--color-bright);
		font-size: 0.65rem;
		font-weight: 700;
		letter-spacing: 0.03em;
		text-transform: uppercase;
	}
	.chip.off .chip-name {
		color: var(--color-red);
	}
	.chip-sub {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--color-label);
		font-size: 0.56rem;
	}
	/* Le titre d'un cadre tient sur une ligne : il prend une rangée, même en quinconce. */
	.node.head {
		min-height: 0;
		padding-block: 0;
		line-height: 1;
		filter: none;
	}
	.node.head::before,
	.node.head::after {
		display: none;
	}
	.node.head .text {
		flex-direction: row;
		align-items: baseline;
		gap: 0.5rem;
	}
	.node {
		--logo-size: 1.35rem;
		display: flex;
		align-items: center;
		gap: 0.45rem;
		width: 100%;
		pointer-events: auto;
		min-width: 0;
		text-align: left;
		transition: opacity 0.12s;
		min-height: 1.6rem;
		padding: 0.15rem 0.55rem calc(0.15rem + var(--tab));
		background: none;
		line-height: 1.15;
		/* Le bas de la tuile s'arrête `--tab` plus haut, sauf à droite de `--step` : l'excroissance du sous-titre. */
		--tab: 0rem;
		--step: 2rem;
		--nip: 0.3rem;
		--w: 1px;
		--edge: var(--c);
		position: relative;
		isolation: isolate;
		filter: var(
			--no-glow,
			drop-shadow(
				0 0 calc(0.25rem * var(--glow))
					color-mix(in srgb, var(--halo) min(100%, 25% * var(--glow)), transparent)
			)
		);
	}
	.node.tabbed {
		--tab: 0.7rem;
		/* À la largeur du sous-titre : 0,6 em par signe en mono, soit 0.372rem, et ses marges. */
		--step: max(2rem, 100% - var(--tab) - 0.7rem - var(--signs) * 0.372rem);
	}
	.node.tabbed.can-zoom {
		--step: max(2rem, 100% - var(--tab) - 2.4rem - var(--signs) * 0.372rem);
	}
	/* Le fond, puis le trait en anneau, comme `cw-panel`. */
	.node::before,
	.node::after {
		content: '';
		position: absolute;
		inset: 0;
		z-index: -1;
		pointer-events: none;
	}
	.node::before {
		clip-path: polygon(
			0 0,
			100% 0,
			100% calc(100% - var(--nip)),
			calc(100% - var(--nip)) 100%,
			calc(var(--step) + var(--tab)) 100%,
			var(--step) calc(100% - var(--tab)),
			var(--nip) calc(100% - var(--tab)),
			0 calc(100% - var(--tab) - var(--nip))
		);
		background:
			linear-gradient(225deg, var(--color-bright) 0 0.3rem, transparent 0.3rem) calc(100% - 0.2rem)
				0.2rem / 0.6rem 0.6rem no-repeat,
			color-mix(in srgb, var(--c) 16%, #000);
	}
	.node::after {
		--d: calc(var(--w) * 0.41421);
		background: var(--edge);
		clip-path: polygon(
			evenodd,
			0 0,
			100% 0,
			100% calc(100% - var(--nip)),
			calc(100% - var(--nip)) 100%,
			calc(var(--step) + var(--tab)) 100%,
			var(--step) calc(100% - var(--tab)),
			var(--nip) calc(100% - var(--tab)),
			0 calc(100% - var(--tab) - var(--nip)),
			0 0,
			var(--w) var(--w),
			calc(100% - var(--w)) var(--w),
			calc(100% - var(--w)) calc(100% - var(--nip) - var(--d)),
			calc(100% - var(--nip) - var(--d)) calc(100% - var(--w)),
			calc(var(--step) + var(--tab) + var(--d)) calc(100% - var(--w)),
			calc(var(--step) + var(--d)) calc(100% - var(--tab) - var(--w)),
			calc(var(--nip) + var(--d)) calc(100% - var(--tab) - var(--w)),
			var(--w) calc(100% - var(--tab) - var(--nip) - var(--d)),
			var(--w) var(--w)
		);
	}
	.node.tabbed .sub {
		position: absolute;
		right: 0;
		bottom: 1px;
		left: calc(var(--step) + var(--tab) + 0.1rem);
		line-height: 0.8rem;
		color: var(--color-ink);
		/* Le fondu de `cw-clip`, plus court : il sert aussi de marge droite. */
		mask-image: linear-gradient(to right, #000 calc(100% - 0.5rem), transparent);
	}
	.node.tabbed.can-zoom .sub {
		right: 1.7rem;
	}
	.node.tabbed .sub > span {
		padding-right: 0.5rem;
	}
	.node:hover::before {
		background-color: color-mix(in srgb, var(--c) 30%, #000);
	}
	.text {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
	}
	.node.off {
		--logo: var(--color-red);
	}
	.node.unwatched {
		--logo: var(--color-label);
		opacity: 0.55;
	}
	.node.dim {
		opacity: 0.35;
	}
	.node[aria-pressed='true'] {
		--w: 2px;
		--edge: var(--color-bright);
	}
	.node.head[aria-pressed='true'] {
		outline: 1px solid var(--color-bright);
		outline-offset: 1px;
	}
	.node:focus-visible {
		outline: 2px solid var(--color-bright);
		outline-offset: 1px;
	}
	.node b {
		overflow: hidden;
		color: var(--color-bright);
		font-size: 0.95rem;
		letter-spacing: 0.04em;
		text-overflow: ellipsis;
		text-transform: uppercase;
		white-space: nowrap;
	}
	.sub {
		overflow: hidden;
		color: var(--color-label);
		font-family: var(--font-mono);
		font-size: 0.62rem;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.node.off b,
	.node.off .sub,
	.node.tabbed.off .sub {
		color: var(--color-red);
	}
	.legend {
		flex: none;
		display: flex;
		flex-wrap: wrap;
		gap: 0.15rem 0.65rem;
		align-items: center;
		color: var(--color-label);
		font-size: 0.62rem;
	}
	.legend-btn {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		padding: 0.1rem 0.3rem;
		border: 1px solid transparent;
		background: none;
		color: inherit;
		font: inherit;
		transition:
			opacity 0.12s,
			color 0.12s,
			border-color 0.12s;
	}
	.legend-btn:hover {
		border-color: var(--color-line);
		color: var(--color-bright);
	}
	.legend-btn.off {
		opacity: 0.32;
		text-decoration: line-through;
	}
	.legend-btn i {
		display: inline-block;
		width: 1.2rem;
	}
	/* Le trait seul pâlit : le nom garde son contraste. */
	.legend .faint i {
		opacity: 0.45;
	}
	.focus-clear {
		padding: 0.1rem 0.45rem;
		border: 1px solid var(--acc);
		background: color-mix(in srgb, var(--acc) 15%, #000);
		color: var(--acc);
		font: inherit;
		font-weight: 700;
		text-transform: uppercase;
	}
	.focus-clear:hover {
		background: var(--acc-fill);
		color: #000;
	}
	.legend-note {
		margin-left: auto;
	}
	@media (max-width: 1180px) {
		.flx {
			min-height: 22rem;
		}
	}
	/* Téléphone : les vues passent dans l'étiquette (ViewMenu), le schéma se resserre et défile moins. */
	@media (max-width: 640px) {
		.stage {
			min-width: 30rem;
			--col-gap: 1.5rem;
		}
	}
	@container (max-height: 11.5rem) {
		.legend {
			display: none;
		}
	}
	@container (max-height: 9.5rem) {
		.node.tabbed {
			--tab: 0rem;
		}
		.sub {
			display: none;
		}
	}

	/* Le bouton de zoom d'une machine, dans son bloc, à droite : discret jusqu'au survol de la carte. */
	.slot {
		container: slot / inline-size;
		position: relative;
		display: flex;
		min-width: 0;
	}
	/* Bloc étroit : la place va au nom. À peine plus large, il se serre pour garder les deux. */
	@container slot (9.5rem < width <= 12rem) {
		.node:has(:global(.logo)) {
			gap: 0.35rem;
			padding-inline: 0.4rem;
		}
		.node:has(:global(.logo)) b {
			font-size: 0.86rem;
			letter-spacing: 0.02em;
		}
	}
	@container slot (max-width: 9.5rem) {
		.node :global(.logo) {
			display: none;
		}
	}
	.node.can-zoom {
		padding-right: 1.9rem;
	}
	.zoom {
		position: absolute;
		top: 1px;
		right: 1px;
		bottom: 1px;
		z-index: 1;
		width: 1.6rem;
		pointer-events: auto;
		border-left: 1px solid var(--color-line);
		background: rgb(8 10 14 / 0.92);
		clip-path: polygon(0 0, 100% 0, 100% calc(100% - 0.3rem), calc(100% - 0.3rem) 100%, 0 100%);
		color: var(--color-label);
		font-size: 0.78rem;
		opacity: 0;
		transition:
			opacity 0.14s,
			background 0.14s,
			color 0.14s,
			border-color 0.14s;
	}
	/* Dans l'en-tête d'un hôte (cadre macro ou compact) : bouton discret en ligne, jamais étiré sur toute la colonne. */
	.zoom.inline {
		position: static;
		flex: none;
		width: 1.45rem;
		height: 1.35rem;
		border: 1px solid var(--color-line);
		clip-path: none;
	}
	:global(.cw-panel:hover) .zoom,
	.zoom:focus-visible,
	.zoom[aria-expanded='true'] {
		opacity: 1;
	}
	.zoom:hover,
	.zoom[aria-expanded='true'] {
		border-color: var(--acc);
		color: #000;
		background: var(--acc-fill);
	}
	@media (hover: none) {
		.zoom {
			opacity: 1;
		}
	}
</style>
