<script>
	import { onMount, tick, untrack } from 'svelte';
	import { version } from '../../package.json';
	import { goto, invalidateAll } from '$app/navigation';
	import { elapsedLabel, isFrozen } from '#lib/freshness.js';
	import { applySearch } from '#lib/fx/search.js';
	import { startSlotDrag } from '#lib/fx/slot-drag.js';
	import { createMockLive } from '#lib/live.svelte.js';
	import { cardVars } from '#lib/theme/appearance.js';
	import { themeVars } from '#lib/theme/themes.js';
	import Background from '#lib/theme/Background.svelte';
	import AlertTab from '#lib/ui/AlertTab.svelte';
	import AppearancePanel from '#lib/ui/AppearancePanel.svelte';
	import CenterTabs from '#lib/ui/CenterTabs.svelte';
	import EditBar from '#lib/ui/EditBar.svelte';
	import TopologyDetect from '#lib/ui/TopologyDetect.svelte';
	import Header from '#lib/ui/Header.svelte';
	import ServicesControls from '#lib/ui/ServicesControls.svelte';
	import SlotEditor from '#lib/ui/SlotEditor.svelte';
	import {
		addColumn,
		addWidget,
		CELL_REM,
		canSitBeside,
		columnsMatch,
		cycleSpan,
		MAX_COLUMNS,
		moveInOrder,
		moveWidget,
		nudgeWidget,
		removeLastColumn,
		removeWidget,
		resizeColumns,
		resizeFromTop,
		setHeight,
		toggleBeside
	} from '#lib/widgets/edit.js';
	import { gridColumns, groupRows, resolveLayout, slotKey } from '#lib/widgets/layout.js';
	import { WIDGETS } from '#lib/widgets/registry.js';
	import { filterServices, sortServices } from '#lib/widgets/services/filter.js';
	import Ticker from '#lib/widgets/ticker/Component.svelte';
	import { CENTER_TYPES } from '#lib/widgets/types.js';

	const CONFIG_CHECK_MS = 5000;
	const MAX_STREAM_LINES = 200;
	const FRESHNESS_TICK_MS = 5000;
	const SETTLE_MS = 8000;
	const LOST_AFTER_FAILURES = 2;
	const SLOT_MOVE_MS = 220;

	let { data } = $props();

	const appearance = $derived(data.appearance);
	let query = $state('');
	/** @type {number | null} */
	let searchCount = $state(null);
	/** @type {HTMLElement | undefined} */
	let root = $state();

	// Le journal et les vues changent le contenu : la recherche se réapplique après chaque rendu.
	$effect(() => {
		const needle = query;
		void [data, fresh, live.state.lines, streamLines];
		tick().then(() => {
			if (!root) return;
			const count = applySearch(root, needle);
			searchCount = needle.trim() ? count : null;
		});
	});

	const terminal = () => data.widgets.terminal?.data;
	const live = createMockLive(terminal()?.feed ?? []);
	onMount(() => live.start(terminal()?.lines ?? []));

	/** Dernières données reçues, par widget. @type {Record<string, any>} */
	let fresh = $state({});

	/** @param {string} type */
	async function poll(type) {
		if (document.hidden) return;
		try {
			const response = await fetch(`/api/widgets/${type}${location.search}`);
			if (response.ok) fresh[type] = { ...(await response.json()), receivedAt: Date.now() };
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
		return isFrozen(updatedAt, data.refresh[type], now) ? elapsedLabel(now - updatedAt) : null;
	}

	// Un onglet endormi ne relève rien : à son réveil, il se met à jour avant de juger.
	onMount(() => {
		watching = true;
		let last = Date.now();
		const wake = () => {
			settlingUntil = Date.now() + SETTLE_MS;
			Object.keys(data.refresh).forEach((type) => poll(type));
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

	// Chaque widget à source réelle suit son propre rythme, fixé par la config.
	$effect(() => {
		const timers = Object.entries(data.refresh).map(([type, seconds]) =>
			setInterval(() => poll(type), Number(seconds) * 1000)
		);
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
	 * @param {string} type
	 */
	function widgetProps(type) {
		const props = baseProps(type);
		return type === 'terminal' ? { ...props, linkUp: streamUp && !lost } : props;
	}

	/** @param {string} type */
	function baseProps(type) {
		const widget = fresh[type] ?? data.widgets[type];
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
		// Des caméras masquées ne se révèlent pas parce qu'on réorganise le tableau.
		if (type === 'cameras' && editing && !appearance.cameras) {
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
		const [first] = sortServices(matches, appearance.serviceSort);
		if (query.trim() && first) location.assign(first.href);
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
	/** @type {'desktop' | 'wide'} */
	let scope = $state('desktop');
	/** @type {{ services: Record<string, string>, providers: Record<string, string> }} */
	let severities = $state({ services: {}, providers: {} });
	let saving = $state(false);
	let editMessage = $state('');
	let settingsMessage = $state('');
	/** @type {HTMLElement | undefined} */
	let desk = $state();
	/** Carte attrapée : sa place reste marquée dans l'aperçu. @type {string | null} */
	let draggingKey = $state(null);
	/** Séparation en cours de réglage : les témoins d'égalité ne s'affichent qu'à ce moment. */
	let adjustingColumns = $state(false);

	const editing = $derived(draft !== null);
	const liveLayout = $derived(
		editing
			? { ...draft[scope], mobile: draft.mobile }
			: {
					...((wide && data.layouts.wide) || data.layouts.desktop),
					mobile: data.layouts.mobile
				}
	);
	// En édition, tout se voit : un bloc masqué dans les réglages reste déplaçable.
	const columns = $derived(
		resolveLayout(
			liveLayout,
			editing
				? { ...appearance, counters: true, terminal: true, cameras: true, centerBlock: true }
				: appearance
		)
	);
	const hasBand = $derived(columns.some((column) => column.band));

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

	function startEditing() {
		const copy = (/** @type {any} */ layout) => layout && JSON.parse(JSON.stringify(layout));
		draft = {
			desktop: copy(data.layouts.desktop),
			wide: copy(data.layouts.wide),
			mobile: mobileOrder(data.layouts.mobile, data.layouts.desktop.widgets)
		};
		scope = wide && data.layouts.wide ? 'wide' : 'desktop';
		severities = { services: {}, providers: {} };
		editMessage = 'Attrape une carte ; sur le bord d’une autre, elle se place à côté.';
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
			const x = from.left - to.left;
			const y = from.top - to.top;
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
			onstart: () => (draggingKey = key),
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
		const key = `${moved.type}|${moved.center}`;
		updateDraft((layout) => nudgeWidget(layout, index, direction));
		const after = draft[scope].widgets.findIndex(
			(/** @type {any} */ w) => `${w.type}|${w.center}` === key
		);
		editMessage = `${title} : colonne ${draft[scope].widgets[after].col}`;
		// Les cartes sont recréées : le focus clavier suit la poignée.
		await tick();
		/** @type {HTMLElement | null} */ (document.querySelector(`[data-handle="${after}"]`))?.focus();
	}

	/**
	 * Tire le bas d'une carte : la colonne suit en direct, sans animation qui traînerait derrière le pointeur.
	 * @param {PointerEvent} event
	 * @param {number} index
	 * @param {string} title
	 */
	function dragHeight(event, index, title) {
		const slot = /** @type {HTMLElement} */ (event.currentTarget).closest('[data-slot]');
		if (!slot) return;
		event.preventDefault();
		event.stopPropagation();
		const top = slot.getBoundingClientRect().top;
		const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
		const move = (/** @type {PointerEvent} */ moved) => {
			const cells = (moved.clientY - top + rem) / (CELL_REM * rem);
			draft[scope] = setHeight(draft[scope], index, cells);
			editMessage = `${title} : ${draft[scope].widgets[index].height} cases de haut`;
		};
		const stop = () => {
			removeEventListener('pointermove', move);
			removeEventListener('pointerup', stop);
			removeEventListener('pointercancel', stop);
		};
		addEventListener('pointermove', move);
		addEventListener('pointerup', stop);
		addEventListener('pointercancel', stop);
	}

	/**
	 * Tire le haut d'une carte : la limite avec la carte du dessus se déplace si celle-ci a une
	 * hauteur fixée.
	 * @param {PointerEvent} event
	 * @param {number} index
	 * @param {string} title
	 */
	function dragHeightTop(event, index, title) {
		const slot = /** @type {HTMLElement} */ (event.currentTarget).closest('[data-slot]');
		if (!slot) return;
		event.preventDefault();
		event.stopPropagation();
		const start = event.clientY;
		const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
		const cell = CELL_REM * rem;
		const original = draft[scope];
		const widget = original.widgets[index];
		const own = widget.height ?? Math.round((slot.getBoundingClientRect().height + rem) / cell);
		const above = original.widgets
			.slice(0, index)
			.findLast(
				(/** @type {any} */ other) => other.col === widget.col && other.row === widget.row
			)?.height;
		const move = (/** @type {PointerEvent} */ moved) => {
			draft[scope] = resizeFromTop(original, index, own, above, (start - moved.clientY) / cell);
			editMessage = `${title} : ${draft[scope].widgets[index].height} cases de haut`;
		};
		const stop = () => {
			removeEventListener('pointermove', move);
			removeEventListener('pointerup', stop);
			removeEventListener('pointercancel', stop);
		};
		addEventListener('pointermove', move);
		addEventListener('pointerup', stop);
		addEventListener('pointercancel', stop);
	}

	/**
	 * Réglage au clavier ou retour à la hauteur automatique.
	 * @param {number} index
	 * @param {any} slot
	 * @param {number | null} delta
	 */
	function stepHeight(index, slot, delta) {
		const element = document.querySelector(`[data-slot="${index}"]`);
		const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
		const current =
			slot.height ?? Math.round(((element?.clientHeight ?? 0) + rem) / (CELL_REM * rem));
		updateDraft((layout) => setHeight(layout, index, delta === null ? null : current + delta));
	}

	/**
	 * @param {PointerEvent} event
	 * @param {number} gutter
	 */
	function dragGutter(event, gutter) {
		event.preventDefault();
		const start = event.clientX;
		const original = draft[scope].columns;
		const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
		adjustingColumns = true;
		const move = (/** @type {PointerEvent} */ moved) => {
			const columns = resizeColumns(original, gutter, (moved.clientX - start) / rem);
			draft[scope] = { ...draft[scope], columns };
		};
		const stop = () => {
			adjustingColumns = false;
			removeEventListener('pointermove', move);
			removeEventListener('pointerup', stop);
			removeEventListener('pointercancel', stop);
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
			!data.edit.available.length || data.edit.available.includes(type);
		const hasCenter = placed.some(
			(/** @type {any} */ w) => CENTER_TYPES.includes(w.type) && w.center !== false
		);
		const entries = [];
		const add = (/** @type {string} */ type, /** @type {boolean | undefined} */ center) => () => {
			updateDraft((layout) => addWidget(layout, type, center));
			if (!draft.mobile.includes(type)) draft.mobile = [...draft.mobile, type];
			poll(type);
			editMessage = `${titleOf(type)} ajoutée en haut de la dernière colonne.`;
		};
		if (!hasCenter) {
			entries.push({
				key: 'center',
				title: 'Bloc central',
				note: 'trafic, flux et sorties en onglets',
				onadd: add(CENTER_TYPES[0], undefined)
			});
		}
		for (const type of Object.keys(WIDGETS)) {
			if (type === 'ticker' || !usable(type)) continue;
			const isCenterType = CENTER_TYPES.includes(type);
			const present = placed.some(
				(/** @type {any} */ w) => w.type === type && (!isCenterType || w.center === false)
			);
			if (present) continue;
			entries.push({
				key: type,
				title: titleOf(type),
				note: isCenterType ? 'carte seule, hors du bloc central' : '',
				onadd: add(type, isCenterType ? false : undefined)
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
			return 'Le fichier a changé entre-temps : recharge la page pour repartir de sa version.';
		}
		if (response.status === 422) return 'Le fichier obtenu serait invalide : rien n’a été écrit.';
		return `Écriture refusée (${response.status}) : rien n’a été écrit.`;
	}

	/** @param {any} layout */
	const placement = (layout) => ({
		columns: layout.columns,
		widgets: layout.widgets.map((/** @type {any} */ w) => ({
			type: w.type,
			col: w.col,
			row: w.row ?? undefined,
			span: w.span ?? undefined,
			grow: w.grow ?? undefined,
			height: w.height ?? undefined,
			beside: w.beside ?? undefined,
			center: w.center ?? undefined
		}))
	});

	async function saveLayout() {
		saving = true;
		const error = await postEdits({
			layouts: {
				desktop: placement(draft.desktop),
				...(draft.wide ? { wide: placement(draft.wide) } : {}),
				mobile: draft.mobile
			},
			severities
		});
		saving = false;
		if (error) {
			editMessage = error;
			return;
		}
		await invalidateAll();
		draft = null;
	}

	/** Réglages en aperçu : ceux de l'adresse, différents du YAML. */
	const pendingSettings = $derived(
		Object.fromEntries(
			Object.entries(data.appearanceDefaults)
				.filter(([key, value]) => /** @type {any} */ (appearance)[key] !== value)
				.map(([key]) => [key, /** @type {any} */ (appearance)[key]])
		)
	);

	async function saveSettings() {
		const error = await postEdits({ appearance: pendingSettings });
		if (error) {
			settingsMessage = error;
			return;
		}
		await goto('?', { replaceState: true, invalidateAll: true });
		settingsMessage = 'Réglages enregistrés dans le YAML.';
	}

	const rootStyle = $derived(`${themeVars(appearance.theme)};${cardVars(appearance)}`);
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
{#snippet centerTabs()}
	<CenterTabs {appearance} />
{/snippet}
{#snippet servicesControls()}
	<ServicesControls {appearance} />
{/snippet}
{#snippet slotCard(/** @type {any} */ slot, /** @type {boolean} */ fill)}
	{@const { Component, meta } = WIDGETS[slot.type]}
	<div
		class="slot"
		class:frozen={frozenFor(slot.type)}
		class:fill
		class:center={slot.center}
		class:grow={slot.options.expand}
		class:placeholder={slot.key === draggingKey}
		class:sized={slot.height}
		style="--order:{slot.order};--grow:{slot.grow};--h:{slot.height ?? 0}"
		data-slot={slot.index}
		data-key={slot.key}
	>
		{@render frozenBadge(slot.type)}
		<Component
			{...widgetProps(slot.type)}
			options={slot.options}
			searching={!!query.trim()}
			tabs={slot.center ? centerTabs : slot.type === 'services' ? servicesControls : undefined}
		/>
		{#if editing}
			{@const title = slot.center ? 'Bloc central' : meta.title}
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
				onresize={(event) => dragHeight(event, slot.index, title)}
				onresizetop={(event) => dragHeightTop(event, slot.index, title)}
				onheight={(delta) => stepHeight(slot.index, slot, delta)}
				onspan={() => updateDraft((layout) => cycleSpan(layout, slot.index))}
				onremove={() => updateDraft((layout) => removeWidget(layout, slot.index))}
			/>
		{/if}
	</div>
{/snippet}

<div
	bind:this={root}
	class="desktop"
	class:still={!appearance.animations}
	class:fx-state={appearance.effects === 'state'}
	class:gauges-neon={appearance.gaugeStyle === 'neon'}
	style={rootStyle}
>
	<Background
		theme={appearance.theme}
		background={appearance.background}
		horizon={appearance.horizon}
		scanlines={appearance.scanlines}
	/>

	<a class="skip font-mono" href="#desk">Aller au tableau de bord</a>

	<div class="shell">
		<Header
			title={data.title}
			brand={data.brand}
			host={data.widgets.node?.data?.name?.toLowerCase() ?? '—'}
			{version}
			{demoLabel}
			artifacts={appearance.artifacts}
			logoGlitch={appearance.logoGlitch}
			animations={appearance.animations && !calm}
			bind:query
			{searchCount}
			onsearch={openFirstMatch}
			onedit={data.edit.enabled && !editing ? startEditing : undefined}
		/>

		{#if data.configErrors.length}
			<div class="config-errors font-mono text-data" role="alert">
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

		<main
			id="desk"
			tabindex="-1"
			bind:this={desk}
			class="desk"
			class:editing
			style="--grid-columns:{gridColumns(liveLayout.columns)}"
		>
			{#each columns as column, c (c)}
				<div
					class="column"
					data-col={c + 1}
					style="--c:{c + 1};--rows:{hasBand && !column.covered ? 2 : 1}"
				>
					{#each groupRows(column.main) as row (row[0].key)}
						{#if row.length === 1}
							{@render slotCard(row[0], WIDGETS[row[0].type].meta.fill)}
						{:else}
							{@const growing = row.filter((slot) => WIDGETS[slot.type].meta.fill)}
							<div
								class="row"
								class:fill={growing.length}
								style="--grow:{Math.max(1, ...growing.map((slot) => slot.grow))}"
								data-row
							>
								{#each row as slot (slot.key)}
									{@render slotCard(slot, false)}
								{/each}
							</div>
						{/if}
					{/each}
					{#if column.bottom.length}
						<div class="bottom" class:single={column.bottom.length < 2} data-bottom>
							{#each column.bottom as slot (slot.key)}
								{@render slotCard(slot, false)}
							{/each}
						</div>
					{/if}
					{#if editing && c < columns.length - 1}
						<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
						<div
							class="gutter"
							class:matched={adjustingColumns && columnsMatch(liveLayout.columns)}
							role="separator"
							aria-orientation="vertical"
							aria-label="Largeur des colonnes {c + 1} et {c + 2}. Flèches gauche et droite."
							aria-valuenow={parseFloat(liveLayout.columns[c]) || 0}
							tabindex="0"
							onpointerdown={(event) => dragGutter(event, c)}
							onkeydown={(event) => keyGutter(event, c)}
							onblur={() => (adjustingColumns = false)}
						></div>
					{/if}
				</div>
				{#if column.band}
					<div class="band" style="--c:{c + 1};--span:{column.band.span}">
						{@render slotCard(column.band, false)}
					</div>
				{/if}
			{/each}
		</main>
	</div>

	<AlertTab {incidents} {now} {appearance} onsee={seeIncidents} />

	{#if editing}
		<TopologyDetect
			onsave={async (topology) => {
				const failure = await postEdits({ topology });
				if (!failure) await invalidateAll();
				return failure;
			}}
		/>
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
			message={editMessage}
			onscope={chooseScope}
			onaddcolumn={() => updateDraft(addColumn)}
			onremovecolumn={() => updateDraft(removeLastColumn)}
			onmobile={(type, delta) => (draft.mobile = moveInOrder(draft.mobile, type, delta))}
			onseverity={(kind, id, severity) => (severities[kind][id] = severity)}
			oncancel={() => (draft = null)}
			onsave={saveLayout}
		/>
	{/if}

	<Ticker {...widgetProps('ticker')} />
	<AppearancePanel
		{appearance}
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
	.config-errors {
		padding: 0.6rem 0.9rem;
		border: 1px solid var(--color-red);
		background: #000;
		color: var(--color-bright);
	}
	/* Cible du lien d'évitement : le focus y passe sans encadrer tout le tableau. */
	.desk:focus {
		outline: none;
	}
	.desk {
		flex: 1;
		display: grid;
		grid-template-columns: var(--grid-columns);
		grid-template-rows: minmax(0, 1fr) auto;
		gap: 1rem;
	}
	/* En édition, la barre recouvre l'en-tête et les commandes ont besoin de place dans les cartes. */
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
		background-size: 2rem 2rem;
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
		gap: 1rem;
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
		gap: 1rem;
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
	/* Le bloc central n'est jamais coupé : s'il manque de la hauteur, la page défile. */
	.slot.center {
		min-height: min-content;
	}
	/* Prend la place libre sans jamais passer sous la hauteur de son contenu. */
	.slot.grow {
		flex: 1 0 auto;
	}
	.bottom {
		flex: none;
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 1rem;
	}
	.bottom.single {
		grid-template-columns: minmax(0, 1fr);
	}

	/* Hauteur imposée, en cases. Le dernier rem rattrape l'écart entre deux cartes : un empilement de
	   cartes réglées reste calé sur la grille. La carte devient un conteneur pour adapter son contenu. */
	@media (min-width: 1181px) {
		.slot.sized {
			flex: none;
			height: calc(var(--h) * 2rem - 1rem);
			min-height: 0;
			container: card / size;
		}
		.row > .slot.sized {
			flex: 1 1 0;
		}
	}

	/* Sous 1180 px : une seule colonne qui défile, dans l'ordre mobile de la config. */
	@media (max-width: 1180px) {
		.desk {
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
		.slot.fill,
		.slot.grow {
			flex: none;
		}
	}
</style>
