<script>
	import { onMount, setContext, tick, untrack } from 'svelte';
	import { TOPOLOGY_DETECT } from '#lib/ui/panel-context.js';
	import { version } from '../../package.json';
	import { goto, invalidateAll, replaceState } from '$app/navigation';
	import { glitchCard } from '#lib/fx/glitch.js';
	import { sourceChoices, typeOfKey } from '#lib/config/instances.js';
	import { elapsedLabel, isFrozen } from '#lib/freshness.js';
	import { applySearch } from '#lib/fx/search.js';
	import { startSlotDrag } from '#lib/fx/slot-drag.js';
	import { createMockLive } from '#lib/live.svelte.js';
	import { appliedAppearance, cardVars, paceVars } from '#lib/theme/appearance.js';
	import { themeVars } from '#lib/theme/themes.js';
	import Background from '#lib/theme/Background.svelte';
	import AlertTab from '#lib/ui/AlertTab.svelte';
	import AppearancePanel from '#lib/ui/AppearancePanel.svelte';
	import CardSource from '#lib/ui/CardSource.svelte';
	import DeskNav from '#lib/ui/DeskNav.svelte';
	import EditBar from '#lib/ui/EditBar.svelte';
	import TabChooser from '#lib/ui/TabChooser.svelte';
	import TopologyDetect from '#lib/ui/TopologyDetect.svelte';
	import Header from '#lib/ui/Header.svelte';
	import ServicesControls from '#lib/ui/ServicesControls.svelte';
	import SlotEditor from '#lib/ui/SlotEditor.svelte';
	import PlateauEditor from '#lib/ui/PlateauEditor.svelte';
	import {
		addColumn,
		addWidget,
		CELL_REM,
		GAP_REM,
		GRID_ROWS,
		canSitBeside,
		columnsMatch,
		cycleSpan,
		MAX_COLUMNS,
		moveInOrder,
		moveTab,
		moveWidget,
		newDesk,
		nudgeWidget,
		removeLastColumn,
		removeWidget,
		moveEdge,
		resizeColumns,
		setHeight,
		toggleBeside,
		toggleTab
	} from '#lib/widgets/edit.js';
	import {
		fitSheet,
		steadyHeight,
		gridColumns,
		groupRows,
		resolveLayout,
		slotKey,
		visibleTypes
	} from '#lib/widgets/layout.js';
	import { DEFAULT_TABS } from '#lib/widgets/types.js';
	import {
		addToPlateau,
		cardsOf,
		evenGuides,
		moveCard as plateauMoveCard,
		moveEdge as plateauMoveEdge,
		onPlateau,
		pickVariant,
		placeCard,
		fits as plateauFits,
		sameScreen,
		plateauSize,
		snapToGuide,
		widgetsOf
	} from '#lib/widgets/plateau.js';
	import { WIDGETS } from '#lib/widgets/registry.js';
	import { filterServices, sortServices } from '#lib/widgets/services/filter.js';
	import Ticker from '#lib/widgets/ticker/Component.svelte';
	import { createNodePick } from '#lib/fx/node-pick.js';

	const CONFIG_CHECK_MS = 5000;
	const MAX_STREAM_LINES = 200;
	const FRESHNESS_TICK_MS = 5000;
	const SETTLE_MS = 8000;
	const LOST_AFTER_FAILURES = 2;
	const SLOT_MOVE_MS = 220;
	/** Le pointeur se pose ce temps sur une case avant que le plateau montre où la carte irait. */
	const PREVIEW_SETTLE_MS = 140;
	const SLIDE_MS = 320;
	const ZOOM_MS = 320;
	const SWIPE_PX = 80;
	const CARD_GLITCH_STEP_MS = 35;

	let { data } = $props();

	/** Les réglages, tels qu'ils s'écrivent dans le YAML. */
	const settings = $derived(data.appearance);
	/** Ce qui s'affiche : le mode léger passe par-dessus les réglages sans les changer. */
	const appearance = $derived(appliedAppearance(settings));
	let query = $state('');
	/** @type {number | null} */
	let searchCount = $state(null);
	/** @type {HTMLElement | undefined} */
	let root = $state();
	/** Tout ce que le mode édition pose sur sa table : le fond, l'en-tête, le desk, le bandeau. @type {HTMLElement | undefined} */
	let sheet = $state();

	// Le journal et les vues changent le contenu : la recherche se réapplique après chaque rendu.
	$effect(() => {
		const needle = query;
		const scope = desk ?? root;
		void [data, fresh, live.state.lines, streamLines];
		tick().then(() => {
			if (!scope) return;
			const count = applySearch(scope, needle);
			searchCount = needle.trim() ? count : null;
		});
	});

	const terminal = () => data.widgets.terminal?.data;
	const live = createMockLive(terminal()?.feed ?? []);
	onMount(() => live.start(terminal()?.lines ?? []));

	/** Dernières données reçues, par widget. @type {Record<string, any>} */
	let fresh = $state({});

	/**
	 * Rythme d'une carte, d'après son type : `node@pve-garage` suit celui de `node`.
	 * @param {string} key
	 */
	const refreshOf = (key) => data.refresh[typeOfKey(key)];

	/** @param {string} key Clé de données : le type, suivi des sources de la carte si elle en choisit. */
	async function poll(key) {
		if (document.hidden) return;
		try {
			const response = await fetch(`/api/widgets/${encodeURIComponent(key)}${location.search}`);
			if (response.ok) fresh[key] = { ...(await response.json()), receivedAt: Date.now() };
		} catch {
			// Serveur injoignable : `frozenFor` et l'onglet ALERTE le signalent, sans vider l'écran.
		}
	}

	/** Horloge de la fraîcheur. @type {number} */
	let now = $state(Date.now());
	let watching = $state(false);
	/** Jusqu'à cet instant, pas de verdict : l'onglet vient de se réveiller et se remet à jour. */
	let settlingUntil = $state(0);

	// Date de chargement des données de la page, pour situer leur âge dans le temps du navigateur.
	const loadedAt = $derived.by(() => {
		void data;
		return Date.now();
	});

	/**
	 * Depuis quand un widget n'a plus rien reçu, en clair, ou `null` s'il est à jour.
	 * @param {string} type
	 */
	function frozenFor(type) {
		if (!watching || now < settlingUntil) return null;
		const latest = fresh[type];
		const widget = latest ?? data.widgets[type];
		if (!widget?.data || typeof widget.age !== 'number') return null;
		const updatedAt = (latest ? latest.receivedAt : loadedAt) - widget.age;
		return isFrozen(updatedAt, refreshOf(type), now) ? elapsedLabel(now - updatedAt) : null;
	}

	// Un onglet endormi ne relève rien : à son réveil, il se met à jour avant de juger.
	onMount(() => {
		watching = true;
		let last = Date.now();
		const wake = () => {
			settlingUntil = Date.now() + SETTLE_MS;
			watched.split(',').forEach((key) => refreshOf(key) && poll(key));
		};
		const onVisible = () => {
			if (!document.hidden) wake();
		};
		const timer = setInterval(() => {
			const current = Date.now();
			if (current - last > FRESHNESS_TICK_MS * 3) wake();
			last = current;
			now = current;
		}, FRESHNESS_TICK_MS);
		document.addEventListener('visibilitychange', onVisible);
		return () => {
			clearInterval(timer);
			document.removeEventListener('visibilitychange', onVisible);
		};
	});

	// Chaque carte affichée suit son propre rythme. Ce qui n'est sur aucun écran n'est pas interrogé :
	// en changeant de desk, ce qui revient se remet à jour tout de suite.
	$effect(() => {
		const keys = watched.split(',').filter((key) => refreshOf(key));
		const timers = keys.map((key) => setInterval(() => poll(key), Number(refreshOf(key)) * 1000));
		untrack(() => {
			const stale = keys.filter(
				(key) => Date.now() - (fresh[key]?.receivedAt ?? loadedAt) > Number(refreshOf(key)) * 1000
			);
			if (!stale.length) return;
			settlingUntil = Date.now() + SETTLE_MS;
			stale.forEach((type) => poll(type));
		});
		return () => timers.forEach(clearInterval);
	});

	/** Journal reçu en direct. @type {{ ts: string, kind: string, text: string }[] | null} */
	let streamLines = $state(null);
	let streamUp = $state(true);

	onMount(() => {
		if (data.widgets.terminal?.source !== 'live') return;
		const source = new EventSource('/api/stream');
		source.onopen = () => (streamUp = true);
		source.onerror = () => (streamUp = false);
		source.onmessage = (event) => {
			const { reset, lines } = JSON.parse(event.data);
			streamLines = reset ? lines : [...(streamLines ?? []), ...lines].slice(-MAX_STREAM_LINES);
		};
		return () => source.close();
	});

	let lost = $state(false);
	let lastContact = $state(Date.now());

	// Config modifiée à chaud : la page se recharge d'elle-même. Ce relevé sert aussi de pouls :
	// s'il échoue plusieurs fois de suite, le serveur ne répond plus.
	onMount(() => {
		let failures = 0;
		const timer = setInterval(async () => {
			if (document.hidden) return;
			try {
				const { revision } = await (await fetch('/api/version')).json();
				failures = 0;
				lastContact = Date.now();
				lost = false;
				if (revision !== data.configRevision) {
					fresh = {};
					await invalidateAll();
				}
			} catch {
				failures += 1;
				if (failures >= LOST_AFTER_FAILURES) lost = true;
			}
		}, CONFIG_CHECK_MS);
		return () => clearInterval(timer);
	});

	/** Test demandé depuis les réglages : un incident fictif, sans rien écrire. */
	let alertTest = $state(false);
	let alertTestSince = 0;
	function toggleAlertTest() {
		alertTestSince = Date.now();
		seenHere = seenHere.filter((id) => id !== 'test');
		alertTest = !alertTest;
	}
	/** Vus dans cette page, en attendant la réponse du serveur. @type {string[]} */
	let seenHere = $state([]);

	/** @param {string[]} ids */
	async function seeIncidents(ids) {
		seenHere = [...seenHere, ...ids];
		const real = ids.filter((id) => id !== 'test');
		if (!real.length) return;
		await Promise.all(
			real.map((id) =>
				fetch('/api/alerts/see', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ id })
				}).catch(() => {})
			)
		);
		await poll('alerts');
		// Le serveur fait foi : si l'alerte revient plus tard, elle doit se manifester à nouveau.
		seenHere = seenHere.filter((other) => !real.includes(other));
	}

	const alertsWidget = $derived(fresh.alerts ?? data.widgets.alerts);
	const alertList = $derived(alertsWidget?.data?.alerts ?? []);

	// Les incidents critiques réels, plus le serveur coupé et le test éventuel.
	const incidents = $derived.by(() => {
		const base = alertsWidget?.receivedAt ?? loadedAt;
		const list = alertList
			.filter((/** @type {any} */ alert) => alert.severity === 'critique')
			.map((/** @type {any} */ alert) => ({
				...alert,
				seen: alert.seen || seenHere.includes(alert.id),
				since: base - (alertsWidget?.age ?? 0) - (alert.ageMs ?? 0)
			}));
		if (lost) {
			list.unshift({
				id: 'server',
				title: 'Preemdesk ne répond plus',
				meta: 'les données affichées ne sont plus à jour',
				since: lastContact,
				fixed: true
			});
		}
		if (alertTest) {
			list.push({
				id: 'test',
				title: "Test de l'alerte",
				meta: 'incident fictif, lancé depuis les réglages',
				since: alertTestSince,
				seen: seenHere.includes('test')
			});
		}
		return list;
	});

	// En mode « lié à l'état », le logo ne s'anime que pour signaler un incident non vu.
	const calm = $derived(
		appearance.effects === 'state' && !incidents.some((/** @type {any} */ i) => !i.seen)
	);

	const sources = $derived(
		Object.values(data.widgets).map((widget) => /** @type {any} */ (widget).source)
	);
	const demoLabel = $derived(
		sources.every((source) => source === 'mock')
			? 'DONNÉES FACTICES'
			: sources.includes('mock')
				? 'EN PARTIE FACTICE'
				: null
	);

	/**
	 * Données d'un widget : les plus récentes, avec les valeurs simulées des widgets factices.
	 * @param {string} key Clé de données : le type, suivi des sources de la carte si elle en choisit.
	 */
	function widgetProps(key) {
		const type = typeOfKey(key);
		const props = baseProps(key);
		if (type === 'services') {
			return {
				...props,
				order: serviceOrderDraft ?? data.serviceOrder,
				onorder: arrangingServices
					? (/** @type {string[]} */ names) => (serviceOrderDraft = names)
					: undefined,
				message: arrangeMessage
			};
		}
		if (type === 'topology' || type === 'flow') {
			const linked = { ...props, picked: pickedNode, nodePick };
			return type === 'topology' && data.edit.enabled
				? { ...linked, onmark: saveNodeMarks }
				: linked;
		}
		return type === 'terminal' ? { ...props, linkUp: streamUp && !lost } : props;
	}

	/** @param {string} key */
	function baseProps(key) {
		const type = typeOfKey(key);
		const widget = fresh[key] ?? data.widgets[key];
		if (!widget?.data) return widget ?? { data: null, status: 'down' };
		if (type === 'node' && widget.source === 'mock' && live.state.cpu !== null) {
			return { ...widget, data: { ...widget.data, cpu: live.state.cpu } };
		}
		if (type === 'terminal' && streamLines) {
			return { ...widget, data: { ...widget.data, lines: streamLines } };
		}
		if (type === 'terminal' && live.state.lines) {
			return { ...widget, data: { ...widget.data, lines: live.state.lines } };
		}
		// Images masquées : la carte garde sa place et ses noms, rien d'autre ne part à l'affichage.
		if (type === 'cameras' && !appearance.cameras) {
			const cams = widget.data.cams.map((/** @type {any} */ { name }) => ({ name }));
			return { ...widget, data: { ...widget.data, cams, event: null } };
		}
		if (type === 'cameras' && widget.source === 'mock') {
			return { ...widget, data: { ...widget.data, event: live.state.cameraEvent } };
		}
		return widget;
	}

	/** Entrée dans la recherche : ouvre le premier service trouvé. */
	function openFirstMatch() {
		const services = data.widgets.services?.data?.services ?? [];
		const matches = filterServices(services, { query });
		const [first] = sortServices(matches, appearance.serviceSort, data.serviceOrder);
		if (query.trim() && first) window.open(first.href, '_blank', 'noopener,noreferrer');
	}

	/** Grand écran : à partir de cette largeur, la disposition dédiée s'applique si elle existe. */
	let wide = $state(untrack(() => data.wideHint));
	onMount(() => {
		const query = matchMedia('(min-width: 2400px)');
		const sync = () => {
			wide = query.matches;
			document.cookie = `preemdesk-wide=${wide ? 1 : 0}; path=/; max-age=31536000; samesite=lax`;
		};
		sync();
		query.addEventListener('change', sync);
		return () => query.removeEventListener('change', sync);
	});

	/** Brouillon du mode édition, rien n'est écrit avant ENREGISTRER. @type {any} */
	let draft = $state(null);
	/** Les desks en cours d'édition. Celui qui est affiché vit dans `draft`. @type {any[]} */
	let parked = $state([]);
	const editing = $derived(draft !== null);
	/** @type {'desktop' | 'wide'} */
	let scope = $state('desktop');
	/** @type {{ services: Record<string, string>, providers: Record<string, string> }} */
	let severities = $state({ services: {}, providers: {} });
	/** Ordre des services en cours de choix, rien tant qu'on n'y a pas touché. @type {string[] | null} */
	let serviceOrderDraft = $state(null);
	/** Les tuiles de la carte Services s'attrapent. Le reste du desk ne bouge pas. */
	let arrangingServices = $state(false);
	let savingServiceOrder = $state(false);
	let arrangeMessage = $state('');
	let configErrorsHidden = $state(false);
	/** Disposition du desk affiché, le temps d'un choix d'onglets hors du mode édition. @type {any} */
	let quickLayout = $state(null);
	let saving = $state(false);
	let editMessage = $state('');
	let settingsMessage = $state('');
	/** Élément de chaque desk, par rang. @type {HTMLElement[]} */
	let deskElements = $state([]);
	/** @type {HTMLElement | undefined} */
	let shell = $state();
	/** Côté réel d'une case de hauteur par desk, en pixels ; absent tant qu'il n'est pas mesuré. @type {Record<string, number>} */
	let cells = $state({});
	/** Rangées en trop d'un desk qui ne tient pas dans la grille commune ; 0 s'il tient. @type {Record<string, number>} */
	let overflowRows = $state({});
	/** Taille de la fenêtre à la dernière mesure : en édition, elle seule peut changer la grille. */
	let measuredFor = '';
	/** Largeur de la première colonne : le logo et le titre l'occupent, les desks démarrent à la deuxième. */
	let identityWidth = $state(0);
	/** Hauteur retenue pour ce desk à cette taille de fenêtre. @type {number | undefined} */
	let steadyRoom;
	let steadyFor = '';
	const MOBILE_MAX_WIDTH = 1180;
	const MAX_CELL_TRIES = 4;
	const MIN_IDENTITY_REM = 16;
	/** La machine choisie d'un clic, la même dans Topologie et dans Flux. */
	let pickedNode = $state(/** @type {string | null} */ (null));
	const nodePick = createNodePick((id) => (pickedNode = id));
	/**
	 * Jusqu'où une case peut rétrécir pour que la page tienne sans défiler : sur un écran bas (1366×768,
	 * 1280×720), les hauteurs réglées deviennent des proportions, et chaque carte s'adapte à la sienne.
	 */
	const MIN_CELL_RATIO = 0.5;
	const TABLE_MARGIN_REM = 0.75;

	/**
	 * Échelle réelle du desk à cet instant, y compris en plein trajet vers sa table. Les positions lues à
	 * l'écran se divisent par elle : la grille et les gestes se comptent dans le repère du desk.
	 */
	function sheetScale() {
		if (!sheet) return 1;
		return sheet.getBoundingClientRect().width / sheet.offsetWidth || 1;
	}

	/** Place du desk sur sa table, `null` hors édition et sous 1180 px. */
	let table = $state(/** @type {{ scale: number, x: number, y: number } | null} */ (null));
	let barHeight = $state(0);
	/** Un geste est en cours : le desk ne change pas d'échelle sous le pointeur. */
	let holdTable = false;

	function fitTable() {
		if (holdTable || !sheet) return;
		barHeight = document.getElementById('edit-bar')?.offsetHeight ?? 0;
		if (innerWidth <= MOBILE_MAX_WIDTH) {
			table = null;
			return;
		}
		const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
		table = fitSheet(
			{ width: sheet.offsetWidth, height: sheet.offsetHeight },
			{ width: innerWidth, height: innerHeight },
			barHeight,
			TABLE_MARGIN_REM * rem
		);
	}

	const holdGesture = () => (holdTable = true);
	function releaseGesture() {
		holdTable = false;
		fitTable();
	}

	/** En édition, le desk se pose entier sous la barre, à l'identique, et reprend sa place en sortant. */
	$effect(() => {
		if (!editing || !sheet) {
			table = null;
			return;
		}
		fitTable();
		const observer = new ResizeObserver(fitTable);
		observer.observe(sheet);
		const bar = document.getElementById('edit-bar');
		if (bar) observer.observe(bar);
		addEventListener('resize', fitTable);
		return () => {
			observer.disconnect();
			removeEventListener('resize', fitTable);
		};
	});

	/** Les desks : ceux du brouillon en édition, avec leur nom, sinon ceux de la config. */
	const desks = $derived(editing ? parked : data.layouts.desks);
	let wantedDesk = $state(
		untrack(() => {
			const at = data.layouts.desks.findIndex((/** @type {any} */ d) => d.id === data.deskId);
			return at === -1 ? 0 : at;
		})
	);
	const current = $derived(Math.min(wantedDesk, desks.length - 1));
	const desk = $derived(deskElements[current]);
	const currentId = $derived(desks[current]?.id);
	/** Desks déjà visités : un desk ne se monte qu'à la première visite. */
	let visited = $state(untrack(() => [wantedDesk]));
	/** Pendant le glissement, les deux desks concernés sont visibles côte à côte. @type {{ from: number, to: number } | null} */
	let sliding = $state(null);
	/** @type {HTMLElement | undefined} */
	let track = $state();

	/**
	 * Tous les desks partagent la même grille : GRID_ROWS rangées dans la hauteur de l'écran, et les
	 * bords des cartes tombent en face d'une colonne à l'autre. Un desk qui ne tient pas (écrit à la main,
	 * ou des cartes à hauteur naturelle trop hautes) voit ses cases se resserrer plutôt que la page
	 * défiler, en secours ; le mode édition dit de combien il dépasse.
	 */
	function measureCell() {
		if (!desk || !shell || !sheet || innerWidth <= MOBILE_MAX_WIDTH) return;
		const measuring = `${currentId}|${innerWidth}x${innerHeight}`;
		if (measuring !== steadyFor) steadyRoom = undefined;
		steadyFor = measuring;
		measuredFor = `${innerWidth}x${innerHeight}`;
		const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
		const scale = sheetScale();
		// Arrondie à l'entier inférieur : une demi-case de trop ferait défiler la page d'un pixel.
		const available = steadyHeight(
			steadyRoom,
			Math.floor(
				innerHeight -
					(desk.getBoundingClientRect().top - sheet.getBoundingClientRect().top) / scale -
					parseFloat(getComputedStyle(shell).paddingBottom) -
					(sheet.offsetHeight - shell.offsetHeight)
			)
		);
		steadyRoom = available;
		const gap = GAP_REM * rem;
		const shared = (available + gap) / GRID_ROWS;
		let next = shared;
		// La plus grande case qui donne la page la plus basse : une colonne sans hauteur réglée ne
		// rétrécit pas avec les cases, et les écraser ailleurs ne gagnerait rien.
		let best = { cell: next, height: Infinity };
		for (let tries = 0; tries < MAX_CELL_TRIES; tries += 1) {
			desk.style.setProperty('--cell', `${next}px`);
			const height = desk.getBoundingClientRect().height / scale;
			if (height < best.height - 1) best = { cell: next, height };
			if (tries === 0) {
				overflowRows[currentId] =
					height <= available ? 0 : Math.ceil((height - available) / shared - 0.01);
			}
			if (height <= available) break;
			const floor = shared * MIN_CELL_RATIO;
			if (next <= floor) break;
			next = Math.max(floor, (available + gap) / Math.ceil((height + gap) / next - 0.01));
		}
		desk.style.setProperty('--cell', `${best.cell}px`);
		cells[currentId] = best.cell;
		// Mesuré depuis le desk, pas depuis l'en-tête : pendant un glissement, le desk qui arrive est encore
		// à côté, et l'écart avec l'en-tête vaudrait toute une page.
		const second = desk.querySelector('[data-col="2"]');
		const room = second
			? (second.getBoundingClientRect().left - desk.getBoundingClientRect().left) / scale -
				parseFloat(getComputedStyle(desk).paddingLeft) -
				rem
			: 0;
		// Une première colonne trop étroite ne contient pas le logo : il garde alors sa largeur. Sur le
		// plateau, c'est le premier repère qui compte (voir plus bas).
		if (!plateauOn) identityWidth = room >= MIN_IDENTITY_REM * rem ? room : 0;
	}
	$effect(() => {
		if (!desk || !sheet) return;
		measureCell();
		// La fenêtre ou le contenu change de taille : la grille se recale. En édition, seule la fenêtre
		// compte : sinon toutes les cartes changeraient de taille à chaque carte déplacée ou étirée.
		const onChange = () => {
			if (!untrack(() => editing) || measuredFor !== `${innerWidth}x${innerHeight}`) measureCell();
			else checkOverflow();
		};
		const observer = new ResizeObserver(onChange);
		observer.observe(desk);
		observer.observe(sheet);
		addEventListener('resize', onChange);
		return () => {
			observer.disconnect();
			removeEventListener('resize', onChange);
		};
	});
	/**
	 * En édition, les cases ne bougent pas, mais le dépassement se recompte à chaque carte réduite ou
	 * agrandie : le message disparaît dès que le desk tient dans la grille.
	 */
	function checkOverflow() {
		if (!desk || !cells[currentId]) return;
		const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
		const gap = GAP_REM * rem;
		const rows = Math.ceil(
			(desk.getBoundingClientRect().height / sheetScale() + gap) / cells[currentId] - 0.01
		);
		overflowRows[currentId] = Math.max(0, rows - GRID_ROWS);
	}

	let plateauBox = $state({ width: 0, height: 0, rem: 16 });
	let windowWidth = $state(0);
	// La carte Topologie propose la détection quand le YAML peut s'écrire.
	setContext(TOPOLOGY_DETECT, {
		get enabled() {
			return data.edit.enabled;
		}
	});

	/** Le plateau : à l'essai derrière `?plateau=1`, et dès qu'un desk est enregistré en plateau. */
	const plateauWanted = $derived(
		Boolean(data.plateau) ||
			Boolean(data.kiosk) ||
			data.layouts.desks.some(
				(/** @type {any} */ item) => item.desktop.plateau || item.wide?.plateau
			)
	);
	/**
	 * Le desk affiché est-il sur le plateau ? Sur grand écran, toujours ; sur un écran étroit, seulement
	 * si sa disposition y tient sans passer sous les minimums (sinon, la pile habituelle). En édition,
	 * toujours : c'est là qu'on crée la disposition d'un petit écran.
	 */
	const plateauOn = $derived.by(() => plateauWanted && Boolean(deskViews[current]?.onBoard));

	/**
	 * La disposition de cet écran, en édition : sa taille, et de quoi la vider ou l'oublier.
	 */
	const screenBar = $derived.by(() => {
		const item = editing ? parked[current] : null;
		const layout = draft?.[scope];
		if (!item?.variants || !layout?.plateau) return null;
		const { cols, rows } = layout.plateau;
		/** @type {{ label: string, onclick: () => void, pressed?: boolean }[]} */
		const actions = [
			{
				label: 'VIDER',
				onclick: () => {
					updateDraft((current) => ({ ...current, widgets: [] }));
					editMessage = 'Plateau vidé : ajoute les cartes voulues depuis la bibliothèque.';
				}
			}
		];
		if (typeof item.target === 'number' && item.target > 0) {
			actions.push({
				label: 'OUBLIER',
				pressed: item.forget,
				onclick: () => {
					item.forget = !item.forget;
					editMessage = item.forget
						? `La disposition de cet écran (${cols} × ${rows}) sera retirée à l'enregistrement : il reprendra la plus proche.`
						: 'La disposition de cet écran est gardée.';
				}
			});
		}
		return {
			label: `ÉCRAN ${cols} × ${rows}${item.target === 'new' ? ' · NOUVEAU' : ''}`,
			actions
		};
	});

	/** Les blocs de l'en-tête, tels que le mode édition les nomme. */
	const HEADER_BLOCKS = {
		logo: 'Le logo',
		desks: 'Les desks',
		tools: 'La recherche et les réglages',
		clock: "L'horloge"
	};

	/**
	 * Où les chaînes de l'en-tête s'aimantent : les bords du plateau et ses colonnes repères, ou les
	 * bords des colonnes, en abscisses à l'écran.
	 */
	function headerSnapLines() {
		const shown = /** @type {HTMLElement | null | undefined} */ (desk?.querySelector('.plateau'));
		if (shown) {
			const box = shown.getBoundingClientRect();
			const guides = [...shown.querySelectorAll('.plateau-guide')].map(
				(guide) => guide.getBoundingClientRect().left
			);
			return [box.left, ...guides, box.right];
		}
		return [...(desk?.querySelectorAll('[data-col]') ?? [])].flatMap((column) => {
			const box = column.getBoundingClientRect();
			return [box.left, box.right];
		});
	}

	// Sur le plateau, le logo garde sa largeur : les chaînes de l'en-tête ne suivent pas les colonnes,
	// elles ont leurs propres leviers.
	$effect(() => {
		if (plateauOn) identityWidth = 0;
	});

	/** Le desk affiché dépasse la grille commune : ses cases sont resserrées, et le mode édition le dit. */
	const overflowNote = $derived(
		!plateauOn && overflowRows[currentId] > 0
			? `Ce desk dépasse la grille de ${overflowRows[currentId]} case${overflowRows[currentId] > 1 ? 's' : ''} : ses cases sont resserrées. Réduis une carte d'autant pour qu'il retrouve la taille commune.`
			: ''
	);
	/** @param {number} rem */
	const cellPx = (rem) => cells[currentId] || CELL_REM * rem;

	/** L'adresse dit le desk affiché : elle se recharge et se partage telle quelle. @param {number} index */
	function syncDeskUrl(index) {
		const url = new URL(location.href);
		if (index === 0) url.searchParams.delete('desk');
		else url.searchParams.set('desk', desks[index].id);
		replaceState(url, {});
	}

	/**
	 * Change de desk : le contenu glisse, l'en-tête et le bandeau restent en place.
	 * @param {number} index
	 */
	async function goToDesk(index) {
		if (index < 0 || index >= desks.length || index === current || sliding) return;
		const from = current;
		if (editing) {
			parkDraft();
			loadDraft(index);
		}
		if (!visited.includes(index)) visited = [...visited, index];
		wantedDesk = index;
		syncDeskUrl(index);

		const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
		if (!appearance.animations || reduced) {
			await tick();
			measureCell();
			return;
		}
		sliding = { from, to: index };
		await tick();
		measureCell();
		// Les cartes qui arrivent glitchent en léger décalé, comme un signal qui se recale.
		desk?.querySelectorAll('section').forEach((card, i) => {
			setTimeout(() => glitchCard(card), 40 + i * CARD_GLITCH_STEP_MS);
		});
		const forward = index > from;
		const slide = track?.animate(
			[
				{ transform: forward ? 'translateX(0)' : 'translateX(-50%)' },
				{ transform: forward ? 'translateX(-50%)' : 'translateX(0)' }
			],
			{ duration: SLIDE_MS, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
		);
		// Un onglet en arrière-plan n'avance pas ses animations : le glissement ne reste jamais suspendu.
		await Promise.race([
			slide?.finished.catch(() => {}),
			new Promise((done) => setTimeout(done, SLIDE_MS + 200))
		]);
		slide?.cancel();
		sliding = null;
	}

	/** @param {KeyboardEvent} event */
	function onDeskKey(event) {
		if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
		const target = /** @type {HTMLElement} */ (event.target);
		if (arrangingServices) {
			if (event.key === 'Escape' && !savingServiceOrder && !target.closest?.('[popover]')) {
				stopArranging();
			}
			return;
		}
		const delta = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
		if (!delta) return;
		if (target.closest?.('input, textarea, select, [role="slider"], [role="separator"], [popover]'))
			return;
		goToDesk(current + delta);
	}

	/** Glissement au doigt, à l'horizontale, hors des schémas qui défilent déjà sur le côté. */
	let swipeStart = /** @type {{ x: number, y: number } | null} */ (null);
	/** @param {TouchEvent} event */
	function onSwipeStart(event) {
		const target = /** @type {HTMLElement} */ (event.target);
		const touch = event.touches[0];
		swipeStart =
			event.touches.length === 1 &&
			!editing &&
			!arrangingServices &&
			!target.closest?.('.scroller, .stage')
				? { x: touch.clientX, y: touch.clientY }
				: null;
	}
	/** @param {TouchEvent} event */
	function onSwipeEnd(event) {
		if (!swipeStart) return;
		const touch = event.changedTouches[0];
		const dx = touch.clientX - swipeStart.x;
		const dy = touch.clientY - swipeStart.y;
		swipeStart = null;
		if (Math.abs(dx) > SWIPE_PX && Math.abs(dy) < Math.abs(dx) / 2) {
			goToDesk(current + (dx < 0 ? 1 : -1));
		}
	}

	/** Carte attrapée : sa place reste marquée dans l'aperçu. @type {string | null} */
	let draggingKey = $state(null);
	/** Séparation en cours de réglage : les témoins d'égalité ne s'affichent qu'à ce moment. */
	let adjustingColumns = $state(false);

	/** La grille de l'écran : la surface du desk en cases de taille fixe, plus nombreuses sur un grand écran. */
	const plateauGrid = $derived(
		plateauBox.width
			? plateauSize(plateauBox.width, plateauBox.height, plateauBox.rem, GAP_REM * plateauBox.rem)
			: null
	);
	/** La grille affichée : en édition, celle du brouillon, qui ne bouge pas pendant les gestes. */
	const shownGrid = $derived(
		editing && draft?.[scope]?.plateau
			? { cols: draft[scope].plateau.cols, rows: draft[scope].plateau.rows }
			: plateauGrid
	);
	/** @param {string} type */
	const isFillType = (type) => Boolean(WIDGETS[type]?.meta.fill);

	/**
	 * Ce qu'on édite d'un desk sur cet écran : la disposition de sa taille (à 10 % près) si elle existe,
	 * sinon une nouvelle, partie de la plus proche à l'échelle, ou d'un plateau vide si celle-ci n'y
	 * tient pas. Les dispositions enregistrées restent à part, pour l'enregistrement.
	 * @param {any} item
	 */
	function editableScreen(item) {
		const grid = /** @type {{ cols: number, rows: number }} */ (plateauGrid);
		const { screens = [], ...main } = item.desktop;
		const variants = [main, ...screens];
		const nearest = pickVariant(variants, grid);
		/** @type {number | 'new'} */
		const target =
			nearest === -1 ? 0 : sameScreen(variants[nearest].plateau, grid) ? nearest : 'new';
		let desktop = toPlateauLayout(variants[Math.max(0, nearest)]);
		if (target === 'new' && !plateauFits(cardsOf(desktop.widgets), grid)) {
			desktop = { ...desktop, widgets: [] };
		}
		return {
			...item,
			variants,
			target,
			forget: false,
			// Ce qu'on a ouvert : une disposition d'écran laissée telle quelle ne s'enregistre pas.
			opened: JSON.stringify(placement(desktop)),
			desktop,
			wide: item.wide ? toPlateauLayout(item.wide) : null
		};
	}

	/**
	 * Ce qui s'enregistre d'un desk : sa disposition principale et ses écrans, avec celle de cet écran
	 * remplacée, ajoutée, ou oubliée.
	 * @param {any} item
	 */
	function deskPlacement(item) {
		if (!item.variants) return placement(item.desktop);
		let [main, ...screens] = item.variants;
		const untouched = JSON.stringify(placement(item.desktop)) === item.opened;
		if (item.forget && typeof item.target === 'number' && item.target > 0) {
			screens = screens.filter(
				(/** @type {any} */ _, /** @type {number} */ i) => i !== item.target - 1
			);
		} else if (untouched) {
			// Rien de réglé sur cet écran : les dispositions enregistrées restent telles quelles.
		} else if (item.target === 'new') screens = [...screens, item.desktop];
		else if (item.target === 0) main = item.desktop;
		else {
			screens = screens.map((/** @type {any} */ screen, /** @type {number} */ i) =>
				i === item.target - 1 ? item.desktop : screen
			);
		}
		return {
			...placement(main),
			...(main.plateau
				? { screens: screens.map((/** @type {any} */ screen) => placement(screen)) }
				: {})
		};
	}

	/**
	 * Une disposition au format plateau, à la taille de l'écran : celle d'un plateau enregistré s'y met
	 * à l'échelle, une disposition en colonnes y est convertie. Les réglages des cartes suivent.
	 * @param {any} layout
	 */
	function toPlateauLayout(layout) {
		if (!layout || !plateauGrid) return layout;
		const columns = resolveLayout({ ...layout, mobile: [] }, appearance);
		const { cards, guides } = onPlateau(columns, layout, plateauGrid, isFillType);
		const widgets = [...cards]
			.sort((a, b) => a.index - b.index)
			.map((card) => {
				const { col, row, span, grow, height, beside, x, y, w, h, ...rest } =
					layout.widgets[card.index];
				return { ...rest, x: card.x, y: card.y, w: card.w, h: card.h };
			});
		return { plateau: { cols: plateauGrid.cols, rows: plateauGrid.rows, guides }, widgets };
	}

	/**
	 * Mesure le plateau du desk affiché : sa taille en pixels, et la taille racine qui fixe celle des cases.
	 * @param {HTMLElement} node
	 * @param {boolean} active
	 */
	function measurePlateau(node, active) {
		let on = active;
		const read = () => {
			if (!on || !node.clientWidth) return;
			// Sous la largeur mobile, la page n'a pas de hauteur fixe : le plateau prend ce qui reste de
			// l'écran sous l'en-tête.
			if (innerWidth <= MOBILE_MAX_WIDTH) {
				// En édition, la barre pousse la page vers le bas : le plateau garde la hauteur qu'il aura
				// sans elle, et la page défile sous la barre.
				const bar = root ? parseFloat(getComputedStyle(root).paddingTop) || 0 : 0;
				const top = node.getBoundingClientRect().top + scrollY - bar;
				const height = Math.max(240, innerHeight - top - 16);
				node.style.height = `${height}px`;
				// Ce qui suit le plateau (marge, bandeau) ne doit pas faire défiler la page.
				const over = document.documentElement.scrollHeight - bar - innerHeight;
				if (over > 0) node.style.height = `${Math.max(240, height - over)}px`;
			} else node.style.height = '';
			const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
			const next = { width: node.clientWidth, height: node.clientHeight, rem };
			if (
				next.width !== plateauBox.width ||
				next.height !== plateauBox.height ||
				next.rem !== plateauBox.rem
			) {
				plateauBox = next;
			}
		};
		const observer = new ResizeObserver(read);
		observer.observe(node);
		read();
		addEventListener('resize', read);
		return {
			/** @param {boolean} value */
			update(value) {
				on = value;
				read();
			},
			destroy() {
				observer.disconnect();
				removeEventListener('resize', read);
			}
		};
	}

	const deskViews = $derived(
		desks.map((/** @type {any} */ item, /** @type {number} */ i) => {
			const chosen = editing
				? i === current
					? draft[scope]
					: (scope === 'wide' && item.wide) || item.desktop
				: (i === current && quickLayout) || (wide && item.wide) || item.desktop;
			// Hors édition, l'écran prend la disposition la plus proche de sa taille : la principale ou
			// l'un de ses écrans.
			const variants = [chosen, ...(chosen?.screens ?? [])];
			const variant =
				!editing && plateauWanted && plateauGrid
					? Math.max(0, pickVariant(variants, plateauGrid))
					: 0;
			const { screens, ...picked } = variants[variant] ?? chosen;
			const layout = { ...picked, mobile: editing ? draft.mobile : data.layouts.mobile };
			const columns = resolveLayout(layout, appearance);
			const plateau =
				plateauWanted && shownGrid ? onPlateau(columns, layout, shownGrid, isFillType) : null;
			const onBoard = Boolean(
				plateau &&
				(editing ||
					windowWidth > MOBILE_MAX_WIDTH ||
					plateauFits(plateau.cards, /** @type {{ cols: number, rows: number }} */ (shownGrid)))
			);
			return {
				id: item.id,
				name: item.name,
				layout,
				variant,
				columns,
				hasBand: columns.some((column) => column.band),
				plateau,
				onBoard
			};
		})
	);
	const liveLayout = $derived(deskViews[current].layout);
	/** L'en-tête, le bandeau et l'onglet ALERTE sont sur tous les desks. */
	const ALWAYS_WATCHED = ['node', 'alerts'];
	const watched = $derived(
		[
			...new Set([
				...visibleTypes(liveLayout),
				...ALWAYS_WATCHED,
				// Un bandeau masqué ne coûte plus rien.
				...(appearance.ticker ? ['ticker'] : [])
			])
		]
			.sort()
			.join()
	);

	/**
	 * Ordre mobile éditable : les widgets connus de la config, puis ceux qu'elle n'a pas classés.
	 * @param {string[]} order
	 * @param {{ type: string }[]} widgets
	 */
	function mobileOrder(order, widgets) {
		const known = order.filter((type) => WIDGETS[type]);
		const placed = widgets.map((widget) => widget.type);
		return [...new Set([...known, ...placed])];
	}

	/** @param {any} value */
	const copy = (value) => value && JSON.parse(JSON.stringify(value));

	function startEditing() {
		scrollTo(0, 0);
		parked = copy(data.layouts.desks);
		// Sur le plateau, chaque desk s'édite au format plateau, à la taille de cet écran.
		if (plateauWanted && plateauGrid) {
			parked = parked.map((/** @type {any} */ item) => editableScreen(item));
			const shown = parked[Math.min(wantedDesk, parked.length - 1)];
			if (shown.target === 'new') {
				editMessage = shown.desktop.widgets.length
					? `Cet écran (${plateauGrid.cols} × ${plateauGrid.rows} cases) n'a pas encore sa disposition : tu pars de la plus proche, à l'échelle. Elle s'enregistrera pour les écrans de cette taille.`
					: `Ta disposition ne tient pas sur cet écran (${plateauGrid.cols} × ${plateauGrid.rows} cases) : tu pars d'un plateau vide. Ajoute les cartes voulues depuis la bibliothèque.`;
			}
		}
		const allWidgets = parked.flatMap((/** @type {any} */ item) => item.desktop.widgets);
		const from = parked[Math.min(wantedDesk, parked.length - 1)];
		draft = {
			desktop: copy(from.desktop),
			wide: copy(from.wide),
			mobile: mobileOrder(data.layouts.mobile, allWidgets),
			// La place des chaînes de l'en-tête, réglée par leurs leviers.
			header: { ...data.layouts.header }
		};
		scope = wide && from.wide ? 'wide' : 'desktop';
		severities = { services: {}, providers: {} };
		quickLayout = null;
		stopArranging();
		if (editMessage.startsWith('Cet écran') || editMessage.startsWith('Ta disposition')) return;
		editMessage = plateauOn
			? 'Attrape une carte pour la déplacer, tire un de ses bords pour la redimensionner : ses voisines suivent.'
			: 'Attrape une carte ; sur le bord d’une autre, elle se place à côté.';
	}

	function stopEditing() {
		draft = null;
		parked = [];
		wantedDesk = Math.min(wantedDesk, data.layouts.desks.length - 1);
		syncDeskUrl(wantedDesk);
		// Fin de l'édition : la grille reprend sa mesure, seulement maintenant.
		tick().then(measureCell);
	}

	/** Range le brouillon du desk affiché avant d'en quitter l'édition. */
	function parkDraft() {
		parked[current].desktop = draft.desktop;
		parked[current].wide = draft.wide;
	}

	/** @param {number} index */
	function loadDraft(index) {
		draft.desktop = parked[index].desktop;
		draft.wide = parked[index].wide;
		if (scope === 'wide' && !draft.wide) scope = 'desktop';
	}

	async function addDesk() {
		if (!editing) startEditing();
		parkDraft();
		const number = parked.length + 1;
		const fresh = newDesk(
			parked[0].desktop.columns ?? ['24rem', '1fr', '26rem'],
			parked.map((/** @type {any} */ item) => item.id),
			number
		);
		// Sur le plateau, le nouveau desk naît à la taille de cet écran, avec ce que la barre d'édition en
		// montre (taille, VIDER) ; il n'a rien d'enregistré, il s'enregistre donc tel quel.
		if (plateauWanted && plateauGrid) {
			const desktop = toPlateauLayout(fresh.desktop);
			Object.assign(fresh, {
				desktop,
				variants: [desktop],
				target: 0,
				forget: false,
				opened: null
			});
		}
		parked = [...parked, fresh];
		await tick();
		await goToDesk(parked.length - 1);
		editMessage =
			'Nouveau desk : Alertes et Terminal y sont déjà, la bibliothèque propose le reste.';
	}

	/**
	 * @param {number} index
	 * @param {string} name
	 */
	function renameDesk(index, name) {
		const clean = name.trim().toUpperCase().slice(0, 24);
		if (clean) parked[index].name = clean;
	}

	/**
	 * @param {number} index
	 * @param {-1 | 1} delta
	 */
	function moveDesk(index, delta) {
		const to = index + delta;
		if (index < 1 || to < 1 || to >= parked.length) return;
		parkDraft();
		const next = [...parked];
		[next[index], next[to]] = [next[to], next[index]];
		const shownId = parked[current].id;
		parked = next;
		wantedDesk = next.findIndex((/** @type {any} */ item) => item.id === shownId);
		visited = next.map((_, i) => i);
	}

	/** @param {number} index */
	async function removeDesk(index) {
		if (index < 1) return;
		const { name } = parked[index];
		const shownId = parked[current].id;
		parkDraft();
		if (index === current) {
			loadDraft(index - 1);
			wantedDesk = index - 1;
		}
		const next = parked.filter((/** @type {any} */ _, /** @type {number} */ i) => i !== index);
		const shown = next.findIndex((/** @type {any} */ item) => item.id === shownId);
		parked = next;
		if (shown !== -1) wantedDesk = shown;
		visited = next.map((_, i) => i);
		editMessage = `${name} supprimé du brouillon : ANNULER le rétablit.`;
	}

	/** Carte à onglets dont on choisit les onglets, et le bouton d'où la liste s'ouvre. @type {string | null} */
	let choosingTabs = $state(null);
	/** @type {HTMLElement | null} */
	let tabsAnchor = $state(null);
	let tabsMessage = $state('');
	const tabsLayout = $derived(editing ? draft[scope] : liveLayout);
	const chosenTabsIndex = $derived(
		choosingTabs
			? tabsLayout.widgets.findIndex(
					(/** @type {any} */ widget) => slotKey(widget) === choosingTabs
				)
			: -1
	);
	const chosenTabs = $derived(
		chosenTabsIndex === -1 ? [] : (tabsLayout.widgets[chosenTabsIndex].tabs ?? DEFAULT_TABS)
	);

	/**
	 * @param {string} key
	 * @param {EventTarget | null} anchor
	 */
	async function openTabChooser(key, anchor) {
		choosingTabs = key;
		tabsAnchor = /** @type {HTMLElement | null} */ (anchor);
		await tick();
		document.getElementById('edit-tabs')?.showPopover();
	}

	/** @param {(layout: any, index: number) => any} change */
	function changeTabs(change) {
		if (chosenTabsIndex === -1) return;
		const next = change(tabsLayout, chosenTabsIndex);
		if (editing) draft[scope] = next;
		else quickLayout = next;
	}

	/**
	 * Écrit les nœuds non surveillés ou déclarés éteints, et remet aussitôt à jour ce qui les affiche.
	 * @param {'unwatched' | 'switchedOff'} field
	 * @param {string[]} ids
	 * @returns {Promise<string | null>} Le message d'erreur, ou rien si c'est écrit.
	 */
	async function saveNodeMarks(field, ids) {
		const error = await postEdits({ [field]: ids });
		if (error) return error;
		await invalidateAll();
		await Promise.all(['topology', 'flow', 'services'].map((type) => poll(type)));
		return null;
	}

	/** Hors du mode édition, le choix s'écrit à la fermeture de la liste. */
	async function saveQuickTabs() {
		if (editing || !quickLayout) return;
		const isWide = wide && desks[current].wide;
		const changed = placement(quickLayout);
		const error = await postEdits({
			layouts:
				current === 0
					? isWide
						? { wide: changed }
						: { desktop: { ...changed, name: desks[0].name } }
					: {
							desks: desks.slice(1).map((/** @type {any} */ item, /** @type {number} */ i) => {
								const shown = i + 1 === current;
								return {
									id: item.id,
									name: item.name,
									...(shown && !isWide ? changed : placement(item.desktop)),
									...(item.wide ? { wide: shown && isWide ? changed : placement(item.wide) } : {})
								};
							})
						}
		});
		if (error) {
			// Rien n'est écrit : la liste se rouvre, avec le choix en cours et la raison.
			tabsMessage = error;
			document.getElementById('edit-tabs')?.showPopover();
			return;
		}
		tabsMessage = '';
		await invalidateAll();
		quickLayout = null;
	}

	/**
	 * Change le brouillon : chaque carte glisse de son ancienne place vers la nouvelle. Une carte
	 * recréée dans une autre colonne se retrouve grâce à sa clé.
	 * @param {(layout: any) => any} change
	 */
	async function updateDraft(change) {
		const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
		if (!desk || !appearance.animations || reduced) {
			draft[scope] = change(draft[scope]);
			return;
		}
		/** @type {Map<string, DOMRect>} */
		const before = new Map();
		for (const slot of desk.querySelectorAll('[data-key]')) {
			before.set(/** @type {HTMLElement} */ (slot).dataset.key ?? '', slot.getBoundingClientRect());
		}
		draft[scope] = change(draft[scope]);
		await tick();
		for (const element of desk.querySelectorAll('[data-key]')) {
			const slot = /** @type {HTMLElement} */ (element);
			for (const running of slot.getAnimations()) {
				if (running.id === 'slot-move') running.cancel();
			}
			const from = before.get(slot.dataset.key ?? '');
			if (!from) continue;
			const to = slot.getBoundingClientRect();
			const scale = sheetScale();
			const x = (from.left - to.left) / scale;
			const y = (from.top - to.top) / scale;
			if (Math.abs(x) + Math.abs(y) < 1) continue;
			const move = slot.animate(
				[{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }],
				{ duration: SLOT_MOVE_MS, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }
			);
			move.id = 'slot-move';
		}
	}

	/** @param {'desktop' | 'wide'} next */
	function chooseScope(next) {
		if (next === 'wide' && !draft.wide) {
			draft.wide = JSON.parse(JSON.stringify(draft.desktop));
			editMessage =
				'Grand écran : part de la disposition de bureau, pour 2400 px de large et plus.';
		}
		scope = next;
	}

	/**
	 * Attrape une carte : le brouillon suit en direct, et revient à son état si on annule.
	 * @param {PointerEvent} event
	 * @param {number} index
	 */
	function dragSlot(event, index) {
		if (!desk || !root) return;
		const element = /** @type {HTMLElement | null} */ (
			/** @type {HTMLElement} */ (event.currentTarget).closest('[data-slot]')
		);
		if (!element) return;
		const key = slotKey(draft[scope].widgets[index]);
		const snapshot = draft[scope];
		startSlotDrag(event, {
			desk,
			root,
			element,
			onstart: () => {
				holdGesture();
				draggingKey = key;
			},
			onpreview: (target) => {
				updateDraft((layout) => {
					const from = layout.widgets.findIndex(
						(/** @type {any} */ widget) => slotKey(widget) === key
					);
					return moveWidget(layout, from, target);
				});
			},
			onend: (kept) => {
				draggingKey = null;
				if (!kept) draft[scope] = snapshot;
				tick().then(releaseGesture);
			}
		});
	}

	/**
	 * @param {number} index
	 * @param {'up' | 'down' | 'left' | 'right'} direction
	 * @param {string} title
	 */
	async function nudgeSlot(index, direction, title) {
		const moved = draft[scope].widgets[index];
		const key = slotKey(moved);
		updateDraft((layout) => nudgeWidget(layout, index, direction));
		const after = draft[scope].widgets.findIndex((/** @type {any} */ w) => slotKey(w) === key);
		editMessage = `${title} : colonne ${draft[scope].widgets[after].col}`;
		// Les cartes sont recréées : le focus clavier suit la poignée.
		await tick();
		/** @type {HTMLElement | null | undefined} */ (
			desk?.querySelector(`[data-handle="${after}"]`)
		)?.focus();
	}

	/**
	 * État de la colonne d'une carte, lu au début d'un geste pour rester le même jusqu'à la fin.
	 * @param {number} index
	 */
	function gridAt(index) {
		const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
		const step = cellPx(rem);
		const scale = sheetScale();
		const gap = GAP_REM * rem;
		const rowsOf = (/** @type {number} */ height) => Math.round((height / scale + gap) / step);
		/** @type {Map<number, number>} */
		const measured = new Map();
		for (const element of desk?.querySelectorAll('[data-slot]') ?? []) {
			measured.set(
				Number(/** @type {HTMLElement} */ (element).dataset.slot),
				rowsOf(element.getBoundingClientRect().height)
			);
		}
		return {
			step: step * scale,
			grid: {
				measured: (/** @type {number} */ at) => measured.get(at) ?? 1,
				// La grille commune : une colonne grandit jusqu'à GRID_ROWS cases, pas au-delà. Un desk qui
				// dépasse déjà ne peut que rétrécir.
				total: GRID_ROWS,
				isFill: (/** @type {string} */ type) => Boolean(WIDGETS[type]?.meta.fill)
			}
		};
	}

	/**
	 * Tire un bord de carte : la frontière suit le pointeur, en cases, et rien d'autre ne bouge. La grille
	 * reste figée pendant le geste, sans quoi toutes les cartes changeraient de taille sous le pointeur.
	 * @param {PointerEvent} event
	 * @param {number} index
	 * @param {string} title
	 * @param {'top' | 'bottom'} edge
	 */
	function dragEdge(event, index, title, edge) {
		const slot = /** @type {HTMLElement} */ (event.currentTarget).closest('[data-slot]');
		if (!slot) return;
		event.preventDefault();
		event.stopPropagation();
		const start = event.clientY;
		const original = draft[scope];
		const { step, grid } = gridAt(index);
		holdGesture();
		const move = (/** @type {PointerEvent} */ moved) => {
			const delta = (moved.clientY - start) / step;
			const next = moveEdge(original, index, edge, delta, grid);
			draft[scope] = next;
			const { height } = next.widgets[index];
			const stuck =
				Math.round(delta) !== 0 &&
				next.widgets.every((w, i) => w.height === original.widgets[i].height);
			editMessage = stuck
				? `${title} : plus de place de ce côté, réduis d'abord une carte voisine.`
				: height
					? `${title} : ${height} cases de haut`
					: editMessage;
		};
		const stop = () => {
			removeEventListener('pointermove', move);
			removeEventListener('pointerup', stop);
			removeEventListener('pointercancel', stop);
			releaseGesture();
		};
		addEventListener('pointermove', move);
		addEventListener('pointerup', stop);
		addEventListener('pointercancel', stop);
	}

	/** Le plateau du desk affiché en édition : sa grille, ses repères et sa place à l'écran. */
	function plateauFrame() {
		const element = /** @type {HTMLElement | null | undefined} */ (desk?.querySelector('.plateau'));
		const layout = draft?.[scope];
		if (!element || !layout?.plateau) return null;
		return {
			rect: element.getBoundingClientRect(),
			grid: { cols: layout.plateau.cols, rows: layout.plateau.rows },
			guides: /** @type {number[]} */ (layout.plateau.guides ?? [])
		};
	}

	/**
	 * Le pointeur, en cases du plateau.
	 * @param {PointerEvent} event
	 * @param {NonNullable<ReturnType<typeof plateauFrame>>} frame
	 */
	const cellAt = (event, frame) => ({
		x: ((event.clientX - frame.rect.left) / frame.rect.width) * frame.grid.cols,
		y: ((event.clientY - frame.rect.top) / frame.rect.height) * frame.grid.rows
	});

	/**
	 * Pourquoi un bord s'arrête : le bord du plateau, le minimum de la carte, ou ses voisines.
	 * @param {any} card
	 * @param {'left' | 'right' | 'top' | 'bottom'} edge
	 * @param {{ cols: number, rows: number }} grid
	 * @param {boolean} shrinking
	 */
	function limitReason(card, edge, grid, shrinking) {
		if (shrinking) {
			return `déjà à sa taille minimale (${Math.min(card.minW, grid.cols)} × ${Math.min(card.minH, grid.rows)}).`;
		}
		const atBorder =
			(edge === 'left' && card.x === 0) ||
			(edge === 'top' && card.y === 0) ||
			(edge === 'right' && card.x + card.w === grid.cols) ||
			(edge === 'bottom' && card.y + card.h === grid.rows);
		return atBorder
			? 'bord du plateau atteint.'
			: 'plus de place de ce côté, les voisines sont à leur taille minimale.';
	}

	/**
	 * Tire un bord de carte : la carte prend les cases libres, puis pousse et rétrécit ses voisines.
	 * @param {PointerEvent} event
	 * @param {number} index
	 * @param {'left' | 'right' | 'top' | 'bottom'} edge
	 */
	function dragPlateauEdge(event, index, edge) {
		const frame = plateauFrame();
		if (!frame) return;
		event.preventDefault();
		event.stopPropagation();
		const original = cardsOf(draft[scope].widgets);
		const base = original[index];
		const title = titleOf(base.type);
		const horizontal = edge === 'left' || edge === 'right';
		const line =
			edge === 'left'
				? base.x
				: edge === 'right'
					? base.x + base.w
					: edge === 'top'
						? base.y
						: base.y + base.h;
		const start = cellAt(event, frame);
		holdGesture();
		const move = (/** @type {PointerEvent} */ moved) => {
			const now = cellAt(moved, frame);
			let to = line + Math.round(horizontal ? now.x - start.x : now.y - start.y);
			if (horizontal) to = snapToGuide(to, frame.guides);
			const shift = to - line;
			const delta = edge === 'left' || edge === 'top' ? -shift : shift;
			const result = plateauMoveEdge(original, index, edge, delta, frame.grid);
			draft[scope] = { ...draft[scope], widgets: widgetsOf(result.cards) };
			const card = result.cards[index];
			editMessage = result.limited
				? `${title} : ${limitReason(card, edge, frame.grid, delta < 0)}`
				: `${title} : ${card.w} × ${card.h} cases`;
		};
		const stop = () => {
			removeEventListener('pointermove', move);
			removeEventListener('pointerup', stop);
			removeEventListener('pointercancel', stop);
			releaseGesture();
		};
		addEventListener('pointermove', move);
		addEventListener('pointerup', stop);
		addEventListener('pointercancel', stop);
	}

	/**
	 * Attrape une carte du plateau : une copie suit le pointeur, sa place s'éclaire, et le plateau se
	 * réorganise en direct à chaque case franchie. Les cartes recouvertes se décalent vers la place
	 * libre, rétrécissent, ou échangent leur rectangle avec elle (`placeCard`). Échap annule.
	 * @param {PointerEvent} event
	 * @param {number} index
	 */
	function dragPlateauCard(event, index) {
		const frame = plateauFrame();
		const element = /** @type {HTMLElement | null} */ (
			/** @type {HTMLElement} */ (event.currentTarget).closest('[data-slot]')
		);
		if (!frame || !element || !root) return;
		event.preventDefault();
		const host = root;
		const snapshot = draft[scope];
		const original = cardsOf(snapshot.widgets);
		const card = original[index];
		const title = titleOf(card.type);
		const start = cellAt(event, frame);
		const offset = { x: start.x - card.x, y: start.y - card.y };
		const box = element.getBoundingClientRect();
		// La copie vit hors du desk posé sur sa table : elle reprend elle-même son échelle.
		const scale = box.width / element.offsetWidth || 1;
		const grab = { x: event.clientX - box.left, y: event.clientY - box.top };
		const from = { x: event.clientX, y: event.clientY };
		/** @type {HTMLElement | null} */
		let ghost = null;
		let lastCell = '';
		let shownCell = '';
		/** @type {ReturnType<typeof setTimeout> | undefined} */
		let settle;
		/** @type {ReturnType<typeof placeCard> | null} */
		let result = null;

		function lift() {
			ghost = /** @type {HTMLElement} */ (element?.cloneNode(true));
			ghost.querySelector('.editor')?.remove();
			ghost.querySelector('.frozen-badge')?.remove();
			ghost.classList.add('slot-ghost');
			ghost.removeAttribute('data-slot');
			ghost.removeAttribute('data-key');
			ghost.style.width = `${element?.offsetWidth}px`;
			ghost.style.height = `${element?.offsetHeight}px`;
			ghost.style.transformOrigin = '0 0';
			host.append(ghost);
			holdGesture();
			draggingKey = slotKey(card);
		}

		const move = (/** @type {PointerEvent} */ moved) => {
			if (!ghost) {
				if (Math.hypot(moved.clientX - from.x, moved.clientY - from.y) < 5) return;
				lift();
			}
			/** @type {HTMLElement} */ (ghost).style.transform =
				`translate(${moved.clientX - grab.x}px, ${moved.clientY - grab.y}px) scale(${scale})`;
			const now = cellAt(moved, frame);
			let x = Math.round(now.x - offset.x);
			const y = Math.round(now.y - offset.y);
			// Le bord gauche ou droit s'aimante aux repères.
			const left = snapToGuide(x, frame.guides);
			const right = snapToGuide(x + card.w, frame.guides);
			if (left !== x) x = left;
			else if (right !== x + card.w) x = right - card.w;
			// Le plateau ne se réorganise qu'une fois le pointeur posé un instant sur une case : en plein
			// mouvement, les autres cartes ne sautent pas d'une solution à l'autre.
			const cell = `${x},${y}`;
			if (cell === lastCell) return;
			lastCell = cell;
			clearTimeout(settle);
			settle = setTimeout(() => preview(x, y), PREVIEW_SETTLE_MS);
		};
		/**
		 * Montre où la carte se poserait en (x, y). Une place impossible ne défait pas l'aperçu
		 * précédent : les cartes ne reviennent pas en arrière pour rien.
		 * @param {number} x
		 * @param {number} y
		 */
		const preview = (x, y) => {
			if (`${x},${y}` === shownCell) return;
			const outcome = placeCard(original, index, x, y, frame.grid);
			const kept = outcome.kind !== 'blocked' && outcome.kind !== 'none';
			if (kept) {
				result = outcome;
				shownCell = `${x},${y}`;
				updateDraft(() => ({ ...snapshot, widgets: widgetsOf(outcome.cards) }));
			}
			const other = outcome.with === undefined ? '' : titleOf(original[outcome.with].type);
			const shifted = (outcome.moved ?? []).map((i) => titleOf(original[i].type));
			editMessage =
				outcome.kind === 'swap'
					? `${title} et ${other} échangent leur place.`
					: outcome.kind === 'make-room'
						? `${title} prend la place ; ${shifted.join(', ')} ${shifted.length > 1 ? 'se décalent' : 'se décale'}.`
						: outcome.kind === 'nearest'
							? `${title} : la place visée est prise, elle ira à la place libre la plus proche.`
							: outcome.kind === 'blocked'
								? `${title} : pas de place ici, même en décalant les autres.`
								: `${title} : colonne ${x + 1}, rangée ${y + 1}`;
		};
		/** @param {boolean} kept */
		const stop = (kept) => {
			removeEventListener('pointermove', move);
			removeEventListener('pointerup', up);
			removeEventListener('pointercancel', cancel);
			removeEventListener('keydown', key);
			clearTimeout(settle);
			if (!ghost) return;
			// Lâchée avant que l'aperçu ait suivi : la dernière case visée compte.
			if (kept && lastCell && lastCell !== shownCell) {
				const [x, y] = lastCell.split(',').map(Number);
				preview(x, y);
			}
			/** @type {HTMLElement} */ (ghost).remove();
			draggingKey = null;
			if (!kept) {
				draft[scope] = snapshot;
				editMessage = `${title} : déplacement annulé.`;
			}
			tick().then(releaseGesture);
		};
		const up = () => stop(true);
		const cancel = () => stop(false);
		const key = (/** @type {KeyboardEvent} */ pressed) => {
			if (pressed.key === 'Escape') stop(false);
		};
		addEventListener('pointermove', move);
		addEventListener('pointerup', up);
		addEventListener('pointercancel', cancel);
		addEventListener('keydown', key);
	}

	/**
	 * Au clavier : déplacer d'une case.
	 * @param {number} index
	 * @param {number} dx
	 * @param {number} dy
	 */
	function nudgePlateau(index, dx, dy) {
		const layout = draft[scope];
		const cards = cardsOf(layout.widgets);
		const card = cards[index];
		const title = titleOf(card.type);
		const result = plateauMoveCard(cards, index, card.x + dx, card.y + dy, layout.plateau);
		if (result.kind === 'blocked' || result.kind === 'none') {
			editMessage = `${title} : pas de place de ce côté.`;
			return;
		}
		updateDraft((current) => ({ ...current, widgets: widgetsOf(result.cards) }));
		const placed = result.cards[index];
		editMessage =
			result.kind === 'swap' && result.with !== undefined
				? `${title} s'échange avec ${titleOf(cards[result.with].type)}.`
				: `${title} : colonne ${placed.x + 1}, rangée ${placed.y + 1}`;
	}

	/**
	 * Au clavier : tirer un bord d'une case.
	 * @param {number} index
	 * @param {'left' | 'right' | 'top' | 'bottom'} edge
	 * @param {number} delta Positif : la carte grandit.
	 */
	function resizePlateau(index, edge, delta) {
		const layout = draft[scope];
		const result = plateauMoveEdge(cardsOf(layout.widgets), index, edge, delta, layout.plateau);
		const card = result.cards[index];
		const title = titleOf(card.type);
		if (result.limited) {
			editMessage = `${title} : ${limitReason(card, edge, layout.plateau, delta < 0)}`;
			return;
		}
		draft[scope] = { ...layout, widgets: widgetsOf(result.cards) };
		editMessage = `${title} : ${card.w} × ${card.h} cases`;
	}

	/** @param {number} index */
	function removeFromPlateau(index) {
		const title = titleOf(draft[scope].widgets[index]?.type);
		updateDraft((layout) => ({
			...layout,
			widgets: layout.widgets.filter((/** @type {any} */ _, /** @type {number} */ i) => i !== index)
		}));
		editMessage = `${title} retirée : sa place est libre. La bibliothèque la propose de nouveau.`;
	}

	/**
	 * Les colonnes repères : leur nombre, ou leur place.
	 * @param {number[]} guides
	 */
	function setGuides(guides) {
		const layout = draft[scope];
		draft[scope] = { ...layout, plateau: { ...layout.plateau, guides } };
	}

	/**
	 * Tire un repère : les bords des cartes s'y aimantent ensuite.
	 * @param {PointerEvent} event
	 * @param {number} at
	 */
	function dragGuide(event, at) {
		const frame = plateauFrame();
		if (!frame) return;
		event.preventDefault();
		event.stopPropagation();
		holdGesture();
		const move = (/** @type {PointerEvent} */ moved) => {
			const x = Math.max(1, Math.min(frame.grid.cols - 1, Math.round(cellAt(moved, frame).x)));
			const guides = [...draft[scope].plateau.guides];
			guides[at] = x;
			setGuides(guides);
			editMessage = `Repère ${at + 1} : case ${x}`;
		};
		const stop = () => {
			removeEventListener('pointermove', move);
			removeEventListener('pointerup', stop);
			removeEventListener('pointercancel', stop);
			releaseGesture();
		};
		addEventListener('pointermove', move);
		addEventListener('pointerup', stop);
		addEventListener('pointercancel', stop);
	}

	/**
	 * Au clavier : déplacer un repère d'une case.
	 * @param {KeyboardEvent} event
	 * @param {number} at
	 */
	function keyGuide(event, at) {
		const step = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
		if (!step) return;
		event.preventDefault();
		const { cols } = draft[scope].plateau;
		const guides = [...draft[scope].plateau.guides];
		guides[at] = Math.max(1, Math.min(cols - 1, guides[at] + step));
		setGuides(guides);
		editMessage = `Repère ${at + 1} : case ${guides[at]}`;
	}

	/**
	 * Réglage au clavier ou retour à la hauteur automatique.
	 * @param {number} index
	 * @param {number | null} delta
	 */
	function stepHeight(index, delta) {
		if (delta === null) {
			updateDraft((layout) => setHeight(layout, index, null));
			return;
		}
		const { grid } = gridAt(index);
		updateDraft((layout) => moveEdge(layout, index, 'bottom', delta, grid));
	}

	/**
	 * @param {PointerEvent} event
	 * @param {number} gutter
	 */
	function dragGutter(event, gutter) {
		event.preventDefault();
		const start = event.clientX;
		const original = draft[scope].columns;
		const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) * sheetScale();
		adjustingColumns = true;
		holdGesture();
		const move = (/** @type {PointerEvent} */ moved) => {
			const columns = resizeColumns(original, gutter, (moved.clientX - start) / rem);
			draft[scope] = { ...draft[scope], columns };
		};
		const stop = () => {
			adjustingColumns = false;
			removeEventListener('pointermove', move);
			removeEventListener('pointerup', stop);
			removeEventListener('pointercancel', stop);
			releaseGesture();
		};
		addEventListener('pointermove', move);
		addEventListener('pointerup', stop);
		addEventListener('pointercancel', stop);
	}

	/**
	 * @param {KeyboardEvent} event
	 * @param {number} gutter
	 */
	function keyGutter(event, gutter) {
		const delta = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
		if (!delta) return;
		event.preventDefault();
		adjustingColumns = true;
		const columns = resizeColumns(draft[scope].columns, gutter, delta * CELL_REM);
		draft[scope] = { ...draft[scope], columns };
	}

	/** @param {string} type */
	const titleOf = (type) => WIDGETS[type]?.meta.title ?? type;

	const library = $derived.by(() => {
		if (!draft) return [];
		const placed = draft[scope].widgets;
		const usable = (/** @type {string} */ type) =>
			type === 'tabs' || !data.edit.available.length || data.edit.available.includes(type);
		const entries = [];
		for (const type of Object.keys(WIDGETS)) {
			if (type === 'ticker' || !usable(type)) continue;
			// Une carte à onglets peut se répéter ; les autres n'ont qu'une place par desk.
			if (type !== 'tabs' && placed.some((/** @type {any} */ w) => w.type === type)) continue;
			entries.push({
				key: type,
				title: titleOf(type),
				note: type === 'tabs' ? 'plusieurs vues dans la place d’une seule' : '',
				onadd: () => {
					if (draft[scope].plateau) {
						const next = addToPlateau(draft[scope], type, DEFAULT_TABS);
						if (!next) {
							editMessage = `${titleOf(type)} : pas de place libre, même à sa taille minimale. Réduis d'abord une carte.`;
							return;
						}
						updateDraft(() => next);
					} else updateDraft((layout) => addWidget(layout, type));
					if (!draft.mobile.includes(type)) draft.mobile = [...draft.mobile, type];
					if (type !== 'tabs') poll(type);
					editMessage = draft[scope].plateau
						? `${titleOf(type)} ajoutée à la première place libre.`
						: `${titleOf(type)} ajoutée en haut de la dernière colonne.`;
				}
			});
		}
		return entries;
	});

	const mobileList = $derived(
		(draft?.mobile ?? []).map((/** @type {string} */ type) => ({ type, title: titleOf(type) }))
	);

	/**
	 * Envoie des modifications au serveur. Il refuse si le fichier a changé depuis le chargement.
	 * @param {Record<string, unknown>} edits
	 * @returns {Promise<string | null>} Le message d'erreur, ou rien si c'est écrit.
	 */
	async function postEdits(edits) {
		const response = await fetch('/api/config', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ revision: data.configRevision, ...edits })
		}).catch(() => null);
		if (!response) return 'Serveur injoignable : rien n’a été écrit.';
		if (response.ok) return null;
		if (response.status === 409) {
			const refused = await response.json().catch(() => null);
			return (
				refused?.message ??
				'Le fichier a changé entre-temps : recharge la page pour repartir de sa version.'
			);
		}
		if (response.status === 422) return 'Le fichier obtenu serait invalide : rien n’a été écrit.';
		return `Écriture refusée (${response.status}) : rien n’a été écrit.`;
	}

	/** La carte dont la source s'écrit, et les refus par carte. */
	let sourceBusy = $state('');
	/** @type {Record<string, string>} */
	let sourceErrors = $state({});

	/**
	 * Le menu de source d'une carte du desk affiché : seulement hors du mode édition, dont le brouillon
	 * s'écrit d'un bloc, et quand la carte a vraiment le choix.
	 * @param {any} slot
	 * @returns {import('#lib/ui/panel-context.js').SourcePicker | null}
	 */
	function pickerFor(slot) {
		if (!data.edit.enabled || editing || quickLayout) return null;
		const choices = sourceChoices(slot.type, data.edit.sources ?? []);
		if (choices.length < 2) return null;
		return {
			choices,
			busy: sourceBusy === slot.key,
			error: sourceErrors[slot.key] ?? '',
			choose: (name) => chooseSource(slot, name)
		};
	}

	/**
	 * Écrit la source choisie dans le YAML, pour cette carte seule.
	 * @param {any} slot
	 * @param {string} name
	 */
	async function chooseSource(slot, name) {
		sourceBusy = slot.key;
		sourceErrors = { ...sourceErrors, [slot.key]: '' };
		const error = await postEdits({
			cardSources: {
				desk: currentId,
				layout: wide && desks[current]?.wide ? 'wide' : 'desktop',
				index: slot.index,
				type: slot.type,
				sources: [name],
				screen: deskViews[current]?.variant || undefined
			}
		});
		sourceBusy = '';
		if (error) {
			sourceErrors = { ...sourceErrors, [slot.key]: error };
			return;
		}
		await invalidateAll();
	}

	/** @param {any} layout */
	const placement = (layout) =>
		layout.plateau
			? {
					plateau: layout.plateau,
					widgets: layout.widgets.map((/** @type {any} */ w) => ({
						type: w.type,
						x: w.x,
						y: w.y,
						w: w.w,
						h: w.h,
						id: w.id ?? undefined,
						tabs: w.tabs ?? undefined,
						sources: w.sources ?? undefined
					}))
				}
			: columnPlacement(layout);

	/** @param {any} layout */
	const columnPlacement = (layout) => ({
		columns: layout.columns,
		widgets: layout.widgets.map((/** @type {any} */ w) => ({
			type: w.type,
			col: w.col,
			row: w.row ?? undefined,
			span: w.span ?? undefined,
			grow: w.grow ?? undefined,
			height: w.height ?? undefined,
			beside: w.beside ?? undefined,
			id: w.id ?? undefined,
			tabs: w.tabs ?? undefined,
			// Pas écrit : il distingue deux cartes du même type, pour que chacune garde son nœud YAML.
			sources: w.sources ?? undefined
		}))
	});

	async function saveLayout() {
		saving = true;
		parkDraft();
		const [first, ...others] = parked;
		const error = await postEdits({
			layouts: {
				desktop: { ...deskPlacement(first), name: first.name },
				...(first.wide ? { wide: placement(first.wide) } : {}),
				mobile: draft.mobile,
				header: draft.header && Object.keys(draft.header).length ? draft.header : null,
				desks: others.map((item) => ({
					id: item.id,
					name: item.name,
					...deskPlacement(item),
					...(item.wide ? { wide: placement(item.wide) } : {})
				}))
			},
			severities
		});
		saving = false;
		if (error) {
			editMessage = error;
			return;
		}
		await invalidateAll();
		stopEditing();
	}

	function stopArranging() {
		arrangingServices = false;
		serviceOrderDraft = null;
		arrangeMessage = '';
	}

	/**
	 * Écrit l'ordre choisi, et le classement avec : le choix de CUSTOM n'était qu'un aperçu dans
	 * l'adresse, l'ordre ne s'afficherait plus au prochain chargement.
	 */
	async function saveServiceOrder() {
		savingServiceOrder = true;
		arrangeMessage = '';
		const error = await postEdits({
			appearance: { serviceSort: 'custom' },
			...(serviceOrderDraft ? { serviceOrder: serviceOrderDraft } : {})
		});
		if (error) arrangeMessage = error;
		else {
			// L'aperçu quitte l'adresse, le reste y reste.
			const params = new URLSearchParams(location.search);
			params.delete('serviceSort');
			await goto(`?${params}`, { replaceState: true, invalidateAll: true, reset: false });
			stopArranging();
		}
		savingServiceOrder = false;
	}

	/**
	 * Hauteur en cases d'une rangée : celle de sa plus haute carte réglée, 0 s'il n'y en a pas.
	 * @param {{ height?: number | null }[]} slots
	 */
	const tallest = (slots) => Math.max(0, ...slots.map((slot) => slot.height ?? 0));

	/** Réglages en aperçu : ceux de l'adresse, différents du YAML. */
	const pendingSettings = $derived(
		Object.fromEntries(
			Object.entries(data.appearanceDefaults)
				.filter(([key, value]) => /** @type {any} */ (settings)[key] !== value)
				.map(([key]) => [key, /** @type {any} */ (settings)[key]])
		)
	);

	/** @returns {Promise<boolean>} Vrai si les réglages sont écrits. */
	async function saveSettings() {
		settingsMessage = '';
		const error = await postEdits({ appearance: pendingSettings });
		if (error) {
			settingsMessage = error;
			return false;
		}
		// L'aperçu quitte l'adresse, le desk affiché y reste.
		await goto(current > 0 ? `?desk=${currentId}` : '?', {
			replaceState: true,
			invalidateAll: true
		});
		return true;
	}

	const rootStyle = $derived(
		`${themeVars(appearance.theme)};${cardVars(appearance)};${paceVars(appearance)};--glow:${appearance.glowLevel / 100};--gap:${GAP_REM}rem`
	);
	const sheetStyle = $derived(
		table ? `--sheet-x:${table.x}px;--sheet-y:${table.y}px;--sheet-scale:${table.scale}` : ''
	);
	/** Durée du trajet vers la table, nulle si les animations sont coupées. */
	const zoomMs = $derived.by(() => {
		void editing;
		const reduced =
			typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
		return appearance.animations && !reduced ? ZOOM_MS : 0;
	});
</script>

<svelte:head>
	<title>{data.title} · Preemdesk</title>
	{#if appearance.scale !== 100}
		{@html `<style>:root{--ui-scale:${appearance.scale / 100}}</style>`}
	{/if}
</svelte:head>

{#snippet frozenBadge(/** @type {string} */ type)}
	{@const since = frozenFor(type)}
	{#if since}
		<span class="frozen-badge font-mono">NO SIGNAL · il y a {since}</span>
	{/if}
{/snippet}
{#snippet servicesControls()}
	<ServicesControls
		{appearance}
		arranging={arrangingServices}
		saving={savingServiceOrder}
		onarrange={data.edit.enabled && !editing ? () => (arrangingServices = true) : undefined}
		onvalidate={saveServiceOrder}
		oncancel={stopArranging}
	/>
{/snippet}
{#snippet slotCard(
	/** @type {any} */ slot,
	/** @type {boolean} */ fill,
	/** @type {boolean} */ active,
	/** @type {boolean} */ onBoard = false
)}
	{@const { Component, meta } = WIDGETS[slot.type]}
	<div
		class="slot"
		class:frozen={frozenFor(slot.dataKey)}
		class:fill
		class:placeholder={slot.key === draggingKey}
		class:sized={slot.height}
		style="--order:{slot.order};--grow:{slot.grow};--h:{slot.height ?? 0}"
		data-slot={slot.index}
		data-key={slot.key}
	>
		{@render frozenBadge(slot.dataKey)}
		{#if slot.type === 'tabs'}
			<Component
				options={slot.options}
				storageKey="preemdesk.tabs.{currentId}.{slot.key}"
				widgets={WIDGETS}
				propsOf={widgetProps}
				searching={!!query.trim()}
				frozenOf={frozenFor}
				badge={frozenBadge}
				onchoose={data.edit.enabled && !editing
					? (/** @type {HTMLElement} */ anchor) => openTabChooser(slot.key, anchor)
					: undefined}
			/>
		{:else}
			<CardSource picker={active ? pickerFor(slot) : null}>
				<Component
					{...widgetProps(slot.dataKey)}
					options={slot.options}
					searching={!!query.trim()}
					tabs={slot.type === 'services' ? servicesControls : undefined}
				/>
			</CardSource>
		{/if}
		{#if editing && active && onBoard}
			<PlateauEditor
				title={meta.title}
				index={slot.index}
				w={slot.w}
				h={slot.h}
				ondrag={(event) => dragPlateauCard(event, slot.index)}
				onedge={(event, edge) => dragPlateauEdge(event, slot.index, edge)}
				onmove={(dx, dy) => nudgePlateau(slot.index, dx, dy)}
				onresize={(edge, delta) => resizePlateau(slot.index, edge, delta)}
				onremove={() => removeFromPlateau(slot.index)}
				ontabs={slot.type === 'tabs'
					? (event) => openTabChooser(slot.key, event.currentTarget)
					: undefined}
			/>
		{:else if editing && active}
			{@const title = meta.title}
			<SlotEditor
				{title}
				index={slot.index}
				height={slot.height}
				span={slot.span}
				canSpan={liveLayout.columns.length > 1}
				beside={slot.beside}
				canBeside={canSitBeside(draft[scope], slot.index)}
				ondrag={(event) => dragSlot(event, slot.index)}
				onbeside={() => updateDraft((layout) => toggleBeside(layout, slot.index))}
				onnudge={(direction) => nudgeSlot(slot.index, direction, title)}
				onresize={(event) => dragEdge(event, slot.index, title, 'bottom')}
				onresizetop={(event) => dragEdge(event, slot.index, title, 'top')}
				onheight={(delta) => stepHeight(slot.index, delta)}
				onspan={() => updateDraft((layout) => cycleSpan(layout, slot.index))}
				onremove={() => updateDraft((layout) => removeWidget(layout, slot.index))}
				ontabs={slot.type === 'tabs'
					? (event) => openTabChooser(slot.key, event.currentTarget)
					: undefined}
			/>
		{/if}
	</div>
{/snippet}

<svelte:window onkeydown={onDeskKey} bind:innerWidth={windowWidth} />

<div
	bind:this={root}
	class="desktop"
	class:still={!appearance.animations}
	class:light={appearance.lightMode}
	class:no-glitch={!appearance.glitches}
	class:no-glow={!appearance.glow}
	class:fx-state={appearance.effects === 'state'}
	class:gauges-neon={appearance.gaugeStyle === 'neon'}
	class:on-table={table}
	class:under-bar={editing && !table}
	style="{rootStyle};--bar-h:{barHeight}px;--zoom-ms:{zoomMs}ms"
>
	<div class="sheet" bind:this={sheet} style={sheetStyle}>
		<Background
			theme={appearance.theme}
			background={appearance.background}
			horizon={appearance.horizon}
			wallpaper={appearance.wallpaper}
			scanlines={appearance.scanlines}
		/>

		<a class="skip font-mono" href="#desk">Aller au tableau de bord</a>

		<div class="shell" bind:this={shell}>
			{#if !data.kiosk}
				<Header
					title={data.title}
					brand={data.brand}
					host={data.widgets.node?.data?.name?.toLowerCase() ?? '—'}
					{version}
					{demoLabel}
					artifacts={appearance.glitches ? appearance.artifacts : 0}
					logoGlitch={appearance.glitches ? appearance.logoGlitch : 0}
					titleSeconds={appearance.titleSeconds}
					badgeSeconds={appearance.badgeSeconds}
					decodeMs={appearance.decodeMs}
					animations={appearance.animations && !calm}
					bind:query
					{searchCount}
					onsearch={openFirstMatch}
					onedit={data.edit.enabled ? startEditing : undefined}
					editAnywhere={plateauWanted}
					{editing}
					{identityWidth}
					places={editing ? draft.header : data.layouts.header}
					snapLines={headerSnapLines}
					onplace={editing
						? (block, value) => {
								draft.header = { ...draft.header, [block]: value };
								const name = HEADER_BLOCKS[block];
								editMessage =
									value === null
										? `${name} : place automatique.`
										: `${name} : à ${Math.round(value * 100)} % de la largeur.`;
							}
						: undefined}
				>
					{#snippet nav()}
						<DeskNav
							{desks}
							{current}
							onselect={goToDesk}
							onadd={data.edit.enabled ? addDesk : undefined}
						/>
					{/snippet}
				</Header>
			{/if}

			{#if data.configErrors.length && !configErrorsHidden}
				<div class="config-errors font-mono text-data" role="alert">
					<button
						type="button"
						class="cw-card-action hide-errors"
						onclick={() => (configErrorsHidden = true)}>MASQUER</button
					>
					<p class="m-0 font-bold">
						Configuration invalide : {data.configIsExample
							? "les données d'exemple restent affichées."
							: 'la dernière version valide reste en service.'}
					</p>
					<ul class="m-0 list-none p-0">
						{#each data.configErrors as { key, line, message } (`${key}-${line}`)}
							<li>{line ? `ligne ${line} · ` : ''}{key} : {message}</li>
						{/each}
					</ul>
				</div>
			{/if}

			<!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_no_noninteractive_tabindex -->
			<main
				id="desk"
				tabindex="-1"
				class="viewport"
				class:clipped={sliding}
				ontouchstart={onSwipeStart}
				ontouchend={onSwipeEnd}
			>
				<div class="track" class:sliding bind:this={track}>
					{#each deskViews as view, i (view.id)}
						<div
							bind:this={deskElements[i]}
							class="desk"
							class:editing
							class:off={sliding ? i !== sliding.from && i !== sliding.to : i !== current}
							inert={i !== current}
							style="--grid-columns:{gridColumns(view.layout.columns)}{cells[view.id]
								? `;--cell:${cells[view.id]}px`
								: ''}"
						>
							{#if visited.includes(i) && plateauWanted && !view.onBoard}
								<!-- Écran étroit sans disposition à sa taille : la pile habituelle, et un plateau
								     invisible qui garde la mesure de l'écran. -->
								<div
									class="plateau probe"
									use:measurePlateau={i === current}
									aria-hidden="true"
								></div>
							{/if}
							{#if visited.includes(i) && view.onBoard}
								<!-- Le plateau : chaque carte occupe son rectangle de cases. -->
								<div
									class="plateau"
									use:measurePlateau={i === current}
									style={shownGrid
										? `--cols:${shownGrid.cols};--rows:${shownGrid.rows}`
										: undefined}
									data-plateau={shownGrid ? `${shownGrid.cols}x${shownGrid.rows}` : undefined}
								>
									{#each view.plateau?.cards ?? [] as card (card.key)}
										<div
											class="plateau-cell"
											style="--x:{card.x + 1};--y:{card.y + 1};--w:{card.w};--hh:{card.h}"
										>
											{@render slotCard({ ...card, height: card.h }, false, i === current, true)}
										</div>
									{/each}
									{#if editing && i === current}
										{#each view.plateau?.guides ?? [] as guide, at (at)}
											<div class="plateau-guide" style="--gx:{guide + 1}">
												<button
													type="button"
													class="guide-handle"
													aria-label="Repère {at + 1}, case {guide}. Flèches gauche et droite."
													onpointerdown={(event) => dragGuide(event, at)}
													onkeydown={(event) => keyGuide(event, at)}
												></button>
											</div>
										{/each}
									{/if}
								</div>
							{:else if visited.includes(i)}
								{#each view.columns as column, c (c)}
									<div
										class="column"
										data-col={c + 1}
										style="--c:{c + 1};--rows:{view.hasBand && !column.covered ? 2 : 1}"
									>
										{#each groupRows(column.main) as row (row[0].key)}
											{#if row.length === 1}
												{@render slotCard(row[0], WIDGETS[row[0].type].meta.fill, i === current)}
											{:else}
												{@const growing = row.filter((slot) => WIDGETS[slot.type].meta.fill)}
												{@const sized = tallest(row)}
												<div
													class="row"
													class:fill={growing.length && !sized}
													class:fit={sized}
													style="--grow:{Math.max(
														1,
														...growing.map((slot) => slot.grow)
													)};--h:{sized}"
													data-row
												>
													{#each row as slot (slot.key)}
														{@render slotCard(slot, false, i === current)}
													{/each}
												</div>
											{/if}
										{/each}
										{#if column.bottom.length}
											<div
												class="bottom"
												class:single={column.bottom.length < 2}
												class:fit={tallest(column.bottom)}
												style="--h:{tallest(column.bottom)}"
												data-bottom
											>
												{#each column.bottom as slot (slot.key)}
													{@render slotCard(slot, false, i === current)}
												{/each}
											</div>
										{/if}
										{#if editing && i === current && c < view.columns.length - 1}
											<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
											<div
												class="gutter"
												class:matched={adjustingColumns && columnsMatch(view.layout.columns)}
												role="separator"
												aria-orientation="vertical"
												aria-label="Largeur des colonnes {c + 1} et {c +
													2}. Flèches gauche et droite."
												aria-valuenow={parseFloat(view.layout.columns[c]) || 0}
												tabindex="0"
												onpointerdown={(event) => dragGutter(event, c)}
												onkeydown={(event) => keyGutter(event, c)}
												onblur={() => (adjustingColumns = false)}
											></div>
										{/if}
									</div>
									{#if column.band}
										<div class="band" style="--c:{c + 1};--span:{column.band.span}">
											{@render slotCard(column.band, false, i === current)}
										</div>
									{/if}
								{/each}
							{/if}
						</div>
					{/each}
				</div>
			</main>
		</div>

		{#if appearance.ticker && !data.kiosk}
			<Ticker {...widgetProps('ticker')} />
		{/if}
	</div>

	<AlertTab {incidents} {now} {appearance} onsee={seeIncidents} zoomed={table !== null} />

	{#if data.edit.enabled}
		<TabChooser
			tabs={chosenTabs}
			available={data.edit.available}
			anchor={tabsAnchor}
			message={tabsMessage}
			ontoggle={(type) => {
				changeTabs((layout, index) => toggleTab(layout, index, type));
				poll(type);
			}}
			onmove={(type, delta) => changeTabs((layout, index) => moveTab(layout, index, type, delta))}
			onclose={saveQuickTabs}
		/>
	{/if}

	{#if data.edit.enabled}
		<TopologyDetect
			onsave={async (topology) => {
				const failure = await postEdits({ topology });
				if (!failure) await invalidateAll();
				return failure;
			}}
		/>
	{/if}
	{#if editing}
		<EditBar
			{scope}
			{library}
			mobile={mobileList}
			services={data.edit.services.map((/** @type {any} */ item) => ({
				...item,
				severity: severities.services[item.name] ?? item.severity
			}))}
			providers={data.edit.providers.map((/** @type {any} */ item) => ({
				...item,
				severity: severities.providers[item.id] ?? item.severity
			}))}
			canAddColumn={liveLayout.columns.length < MAX_COLUMNS}
			canRemoveColumn={removeLastColumn(draft[scope]) !== draft[scope]}
			{saving}
			message={[overflowNote, editMessage].filter(Boolean).join(' ')}
			onscope={chooseScope}
			onaddcolumn={() => updateDraft(addColumn)}
			onremovecolumn={() => updateDraft(removeLastColumn)}
			onmobile={(type, delta) => (draft.mobile = moveInOrder(draft.mobile, type, delta))}
			onseverity={(kind, id, severity) => (severities[kind][id] = severity)}
			oncancel={stopEditing}
			onsave={saveLayout}
			{desks}
			motionMs={zoomMs}
			onadddesk={addDesk}
			onrenamedesk={renameDesk}
			onmovedesk={moveDesk}
			onremovedesk={removeDesk}
			screen={screenBar}
			guides={draft?.[scope]?.plateau
				? {
						count: (draft[scope].plateau.guides?.length ?? 0) + 1,
						onchoose: (/** @type {number} */ count) => {
							setGuides(evenGuides(draft[scope].plateau.cols, count));
							editMessage = `${count} colonne${count > 1 ? 's' : ''} repère${count > 1 ? 's' : ''}, à égale distance.`;
						},
						onequalize: () => {
							const count = (draft[scope].plateau.guides?.length ?? 0) + 1;
							setGuides(evenGuides(draft[scope].plateau.cols, count));
							editMessage = `Repères à égale distance : ${count} colonne${count > 1 ? 's' : ''} d'environ ${Math.floor(draft[scope].plateau.cols / count)} cases.`;
						}
					}
				: null}
		/>
	{/if}

	<AppearancePanel
		appearance={settings}
		{alertTest}
		ontest={toggleAlertTest}
		pending={Object.keys(pendingSettings).length}
		onsave={data.edit.enabled ? saveSettings : undefined}
		saveMessage={settingsMessage}
	/>
</div>

<style>
	/* Desktop : le bloc extensible absorbe la hauteur de l'écran. S'il n'en reste plus
	   (petit écran, grande taille d'interface), la page défile : rien n'est coupé. */
	.desktop {
		position: relative;
		display: flex;
		flex-direction: column;
		min-height: 100dvh;
	}
	.sheet {
		flex: 1 0 auto;
		display: flex;
		flex-direction: column;
		min-height: 100dvh;
		transform-origin: 0 0;
		transition: transform var(--zoom-ms, 0ms) cubic-bezier(0.22, 1, 0.36, 1);
	}
	/* Mode édition : le desk, à l'identique, posé en entier sous la barre. Il ne fait que changer d'échelle :
	   ce qu'on règle ici est exactement ce qui s'affichera. */
	.desktop.on-table {
		height: 100dvh;
		overflow: clip;
		background:
			radial-gradient(rgb(255 255 255 / 0.13) 1px, transparent 1.5px) 0 0 / 1.5rem 1.5rem,
			#050507;
	}
	.on-table > .sheet {
		overflow: clip;
		background: var(--color-void);
		outline: 1px solid color-mix(in srgb, var(--acc) 60%, transparent);
		box-shadow: 0 1rem 3rem #000;
		transform: translate(var(--sheet-x), var(--sheet-y)) scale(var(--sheet-scale));
	}
	/* Sous 1180 px, la page défile : elle passe simplement sous la barre. */
	.desktop.under-bar {
		padding-top: var(--bar-h);
	}
	.shell {
		position: relative;
		z-index: 2;
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 1rem;
		padding: 1rem 1.25rem;
	}
	/* Carte figée : l'information reste lisible, mais ne se fait plus passer pour du direct. */
	.slot {
		position: relative;
	}
	.slot.frozen :global(section) {
		filter: grayscale(0.9);
		opacity: 0.55;
	}
	/* Le badge prend la place des infos de l'en-tête de carte, qui ne sont plus à jour. */
	.slot.frozen :global(section > div:first-child > .ml-auto) {
		visibility: hidden;
	}
	.frozen-badge {
		position: absolute;
		top: 0.45rem;
		right: 1.3rem;
		z-index: 3;
		padding: 0.1rem 0.5rem;
		border: 1px solid var(--color-warn);
		background: #000;
		color: var(--color-bright);
		font-size: 0.72rem;
	}
	.skip {
		position: fixed;
		top: 0.5rem;
		left: 0.5rem;
		z-index: 40;
		padding: 0.7rem 1rem;
		background: #000;
		color: var(--color-bright);
		outline: 2px solid var(--sec);
		transform: translateY(-200%);
	}
	.skip:focus {
		transform: none;
	}
	/* Hors du flux : un message d'erreur ne doit rien changer à la grille qu'il signale. */
	.config-errors {
		position: fixed;
		right: 1rem;
		bottom: 2.6rem;
		left: 1rem;
		z-index: 20;
		padding: 0.6rem 0.9rem;
		border: 1px solid var(--color-red);
		background: #000;
		color: var(--color-bright);
	}
	.hide-errors {
		float: right;
	}
	/* Cible du lien d'évitement : le focus y passe sans encadrer tout le tableau. */
	.viewport:focus {
		outline: none;
	}
	/* Au repos, un seul desk : la page se comporte comme s'il était seul. Pendant le glissement, les
	   deux desks concernés se tiennent côte à côte, le temps du trajet. */
	.viewport {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		margin-inline: -1.25rem;
	}
	.viewport.clipped {
		overflow: hidden;
	}
	.track {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.track.sliding {
		flex-direction: row;
		width: 200%;
	}
	.track.sliding > .desk {
		flex: 0 0 50%;
	}
	.desk.off {
		display: none;
	}
	.desk {
		flex: 1;
		min-width: 0;
		padding-inline: 1.25rem;
		display: grid;
		grid-template-columns: var(--grid-columns);
		grid-template-rows: minmax(0, 1fr) auto;
		gap: var(--gap, 1rem);
	}
	/* Le plateau prend tout le desk ; ses pistes se partagent la surface, une carte en couvre plusieurs. */
	.plateau {
		grid-column: 1 / -1;
		grid-row: 1 / -1;
		display: grid;
		grid-template-columns: repeat(var(--cols, 1), minmax(0, 1fr));
		grid-template-rows: repeat(var(--rows, 1), minmax(0, 1fr));
		gap: var(--gap, 1rem);
		min-width: 0;
		min-height: 0;
	}
	.plateau-cell {
		grid-column: var(--x) / span var(--w);
		grid-row: var(--y) / span var(--hh);
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
	}
	/* En édition, les cases du plateau se voient. */
	.desk.editing .plateau {
		outline: 1px dashed rgb(255 255 255 / 0.28);
		background-image:
			linear-gradient(rgb(255 255 255 / 0.08) 1px, transparent 1px),
			linear-gradient(90deg, rgb(255 255 255 / 0.08) 1px, transparent 1px);
		background-size: calc((100% + var(--gap, 1rem)) / var(--cols))
			calc((100% + var(--gap, 1rem)) / var(--rows));
	}
	.plateau-guide {
		position: relative;
		z-index: 7;
		grid-column: var(--gx);
		grid-row: 1 / -1;
		width: 0;
		border-left: 1px dashed color-mix(in srgb, var(--sec) 70%, transparent);
		pointer-events: none;
	}
	.guide-handle {
		position: absolute;
		top: -0.2rem;
		left: 0;
		width: max(1.75rem, 28px);
		height: max(1.4rem, 22px);
		transform: translateX(-50%);
		border: 0;
		background: var(--sec);
		clip-path: polygon(0 0, 100% 0, 50% 100%);
		cursor: ew-resize;
		pointer-events: auto;
		touch-action: none;
	}
	.guide-handle:focus-visible {
		outline: none;
		background: #fff;
	}
	/* Le plateau qui ne sert qu'à mesurer l'écran, sous une pile : il ne se voit ni ne se touche. */
	.plateau.probe {
		position: absolute;
		inset: 0 1.25rem auto;
		visibility: hidden;
		pointer-events: none;
	}
	.desk {
		position: relative;
	}
	/* La carte remplit son rectangle : la hauteur en cases des colonnes ne s'applique plus. */
	.plateau-cell > :global(.slot.sized),
	.plateau-cell > .slot.sized {
		flex: 1;
		height: auto;
		min-height: 0;
	}
	/* Sans bandeau, la rangée du bas n'existe pas : son écart fausserait la grille d'autant. */
	.desk:not(:has(> .band)) {
		grid-template-rows: minmax(0, 1fr);
	}
	/* En édition, les commandes ont besoin de place dans les cartes. */
	.desk.editing .slot {
		min-height: 3.6rem;
	}
	/* La grille de cases sur laquelle les colonnes se calent. */
	.desk.editing .column,
	.desk.editing .band {
		outline: 1px dashed rgb(255 255 255 / 0.28);
		background-image:
			linear-gradient(rgb(255 255 255 / 0.09) 1px, transparent 1px),
			linear-gradient(90deg, rgb(255 255 255 / 0.09) 1px, transparent 1px);
		background-size: 2rem var(--cell, 2rem);
	}
	/* L'emplacement de la carte attrapée : blanc, seul à trancher sur tous les thèmes. */
	.slot.placeholder {
		outline: 2px dashed #fff;
		outline-offset: -2px;
		background: rgb(255 255 255 / 0.14);
		box-shadow: 0 0 1rem rgb(255 255 255 / 0.35);
	}
	.slot.placeholder > :global(*) {
		visibility: hidden;
	}
	.row {
		flex: none;
		display: flex;
		gap: var(--gap, 1rem);
		min-width: 0;
	}
	.row.fill {
		flex: var(--grow, 1) 1 0;
		min-height: 12rem;
	}
	.row > .slot {
		flex: 1 1 0;
	}
	.band {
		grid-column: var(--c) / span var(--span);
		grid-row: 2;
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.gutter {
		position: absolute;
		top: 0;
		right: -0.8rem;
		bottom: 0;
		z-index: 7;
		width: 0.6rem;
		background: rgb(255 255 255 / 0.45);
		cursor: col-resize;
		touch-action: none;
	}
	.gutter:hover,
	.gutter:focus-visible {
		background: #fff;
	}
	/* La première et la dernière colonne sont égales : les deux séparations le montrent ensemble. */
	.gutter.matched {
		background: #fff;
		box-shadow:
			0 0 0.5rem #fff,
			0 0 1.4rem rgb(255 255 255 / 0.6);
	}
	.gutter.matched::after {
		content: '=';
		position: absolute;
		top: 50%;
		left: 50%;
		display: grid;
		place-items: center;
		width: 1.8rem;
		height: 1.8rem;
		background: #fff;
		color: #000;
		font-family: var(--font-mono);
		font-size: 1.2rem;
		font-weight: 700;
		transform: translate(-50%, -50%);
	}
	.column {
		position: relative;
		grid-column: var(--c);
		grid-row: 1 / span var(--rows);
		display: flex;
		flex-direction: column;
		gap: var(--gap, 1rem);
		min-width: 0;
		min-height: 0;
	}
	.slot {
		flex: none;
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
	}
	.slot.fill {
		flex: var(--grow, 1) 1 0;
		min-height: 12rem;
	}
	.bottom {
		flex: none;
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--gap, 1rem);
	}
	.bottom.single {
		grid-template-columns: minmax(0, 1fr);
	}

	/* Écran bas : les cartes qui remplissent leur colonne descendent plus bas avant de défiler. */
	@media (min-width: 1181px) and (max-height: 820px) {
		.slot.fill,
		.row.fill {
			min-height: 9rem;
		}
	}

	/* Hauteur imposée, en cases de la grille partagée (--cell). Le dernier rem rattrape l'écart entre deux cartes : un empilement de
	   cartes réglées reste calé sur la grille. La carte devient un conteneur pour adapter son contenu. */
	@media (min-width: 1181px) {
		.slot.sized {
			flex: none;
			height: calc(var(--h) * var(--cell, 2rem) - var(--gap, 1rem));
			min-height: 0;
			container: card / size;
		}
		/* Une rangée prend la hauteur de sa plus haute carte, et ses cartes la remplissent. */
		.fit {
			flex: none;
			height: calc(var(--h) * var(--cell, 2rem) - var(--gap, 1rem));
		}
		.fit > .slot.sized {
			height: auto;
		}
		.row > .slot.sized {
			flex: 1 1 0;
		}
		.bottom.fit {
			grid-template-rows: minmax(0, 1fr);
		}

		/* Les cartes sans hauteur réglée s'arrondissent à la case supérieure : leurs bords tombent en face
		   de ceux des autres colonnes. Sans calc-size (Firefox, Safari), elles gardent leur hauteur. */
		.column > .slot:not(.fill, .sized),
		.band > .slot:not(.sized),
		.row:not(.fit, .fill),
		.bottom:not(.fit) {
			height: calc-size(
				auto,
				round(up, size + var(--gap, 1rem), var(--cell, 2rem)) - var(--gap, 1rem)
			);
		}
		/* Ce que l'arrondi ajoute ne reste pas en bande vide sous le contenu : il se répartit entre les
		   lignes d'une carte qui en a assez (le nœud), quelques pixels chacune. */
		.column > .slot:not(.fill, .sized) > :global(.cw-panel:has(> .panel-body > :nth-child(3))) {
			justify-content: space-between;
		}
	}

	/* Sous 1180 px : une seule colonne qui défile, dans l'ordre mobile de la config. */
	@media (max-width: 1180px) {
		.desk:not(.off) {
			display: flex;
			flex-direction: column;
		}
		.column,
		.bottom,
		.band,
		.row {
			display: contents;
		}
		.gutter {
			display: none;
		}
		.slot {
			order: var(--order);
		}
		.slot.fill {
			flex: none;
		}
	}
</style>
