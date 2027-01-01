<script>
	import { onMount, setContext, tick, untrack } from 'svelte';
	import { CONFIG_EDITS, PLATEAU_GESTURE, TOPOLOGY_DETECT } from '#lib/ui/panel-context.js';
	import { version } from '../../package.json';
	import { version as build } from '$app/env';
	import { goto, invalidateAll } from '$app/navigation';
	import { glitchSections, resetGlitch, waitSmooth } from '#lib/fx/glitch.js';
	import { rootRem } from '#lib/fx/rem.js';
	import { playUi, setUiSound } from '#lib/fx/ui-sound.js';
	import {
		CARD_SOURCES,
		cardSource,
		freeSources,
		mobileKey,
		parseDataKey,
		sourceChoices,
		typeOfKey
	} from '#lib/config/instances.js';
	import { galleryLabel } from '#lib/widgets/gallery/origins.js';
	import { elapsedLabel, isFrozen, staleKeys, updatedAtOf } from '#lib/freshness.js';
	import { applySearch, normalize, searchTarget } from '#lib/fx/search.js';
	import { createMockLive } from '#lib/live.svelte.js';
	import { appliedAppearance, cardVars, paceVars } from '#lib/theme/appearance.js';
	import { themeVars } from '#lib/theme/themes.js';
	import { preview } from '#lib/theme/preview.svelte.js';
	import Background from '#lib/theme/Background.svelte';
	import AlertTab from '#lib/ui/AlertTab.svelte';
	import AlertButton from '#lib/ui/AlertButton.svelte';
	import { formatPulseBanner, locateIncidentDesks } from '#lib/ui/alert-banner.js';
	import OnboardingCoach from '#lib/ui/OnboardingCoach.svelte';
	import OnboardingScreen from '#lib/ui/OnboardingScreen.svelte';
	import ServiceFrame from '#lib/ui/ServiceFrame.svelte';
	import AssistantPanel from '#lib/ui/AssistantPanel.svelte';
	import { adminMode, setAdmin } from '#lib/ui/admin-mode.svelte.js';
	import { askAssistant, assistantPanel } from '#lib/assistant/panel.svelte.js';
	import { t } from '#lib/i18n/t.js';
	import { TALKABLE_CARDS } from '#lib/assistant/reads.js';
	import { canFrame } from '#lib/frame.js';
	import AppearancePanel from '#lib/ui/AppearancePanel.svelte';
	import CardSource from '#lib/ui/CardSource.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import DeskNav from '#lib/ui/DeskNav.svelte';
	import EditBar from '#lib/ui/EditBar.svelte';
	import { rememberDesk } from '#lib/ui/last-desk.js';
	import MobileOrder from '#lib/ui/MobileOrder.svelte';
	import TabChooser from '#lib/ui/TabChooser.svelte';
	import TopologyDetect from '#lib/ui/TopologyDetect.svelte';
	import Header from '#lib/ui/Header.svelte';
	import Kiosk from '#lib/ui/Kiosk.svelte';
	import LabelsView from '#lib/ui/LabelsView.svelte';
	import ServicesControls from '#lib/ui/ServicesControls.svelte';
	import PlateauEditor from '#lib/ui/PlateauEditor.svelte';
	import PlateauRulers from '#lib/ui/PlateauRulers.svelte';
	import { neededCells } from '#lib/widgets/fit.js';
	import {
		canRedoHistory,
		canUndoHistory,
		createHistory,
		recordChange,
		redoHistory,
		undoHistory
	} from '#lib/widgets/history.js';
	import { CARD_FIELDS } from '#lib/widgets/fields.js';
	import { cardRefresh, refreshSteps } from '#lib/widgets/refresh.js';
	import {
		GAP_REM,
		buildDesk,
		cardFeeds,
		deskCards,
		moveTab,
		newDesk,
		toggleTab
	} from '#lib/widgets/edit.js';
	import { fitSheet, resolveLayout, slotKey, visibleTypes } from '#lib/widgets/layout.js';
	import { deskNumbers, deskOrder, landingDesk } from '#lib/widgets/desk-order.js';
	import { CARD_CATEGORIES, DEFAULT_TABS, defaultTabs } from '#lib/widgets/types.js';
	import {
		addToPlateau,
		cardsOf,
		moveCard as plateauMoveCard,
		moveEdge as plateauMoveEdge,
		moveEdges as plateauMoveEdges,
		onPlateau,
		pickVariant,
		placeCard,
		fits as plateauFits,
		sameScreen,
		plateauSize,
		widgetsOf,
		FIT_CONTENT
	} from '#lib/widgets/plateau.js';
	import {
		cellAt,
		dropMessage,
		edgeMoves,
		followPointer,
		limitReason,
		resizeMessage
	} from '#lib/widgets/plateau-gestures.js';
	import { WIDGETS } from '#lib/widgets/registry.js';
	import { filterServices, sortServices } from '#lib/widgets/services/filter.js';
	import Ticker from '#lib/widgets/ticker/Component.svelte';
	import { createNodePick } from '#lib/fx/node-pick.js';
	import { postEdits as sendEdits } from '#lib/ui/post-edits.js';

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

	let { data } = $props();
	/** Premier démarrage sans aucune source ni service : accueil calme avant d'ouvrir la démo (?demo=1) ou /settings. */
	const showOnboarding = $derived(data.emptyInstance && !data.demoMode && !data.kiosk);
	$effect.pre(() => {
		assistantPanel.available = !!data.assistant;
	});
	$effect.pre(() => {
		const state = data.admin;
		// Sans suivre ce que `setAdmin` lit : UNLOCK ne doit pas reposer l'état du chargement.
		untrack(() => setAdmin(state));
	});

	/** Les réglages, tels qu'ils s'écrivent dans le YAML, aperçu du panneau compris. */
	const settings = $derived(
		/** @type {typeof data.appearance} */ ({ ...data.appearance, ...preview.values })
	);
	/** La météo sous l'horloge : le réglage, et une source pour la donner. */
	const headerWeather = $derived(settings.headerWeather && data.weatherAvailable);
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
	// La page vient de se recharger (durée de la carte Ressources, desk, config) : ses données sont les plus
	// récentes, et un relevé d'avant, pris avec d'autres réglages, ne doit plus passer devant. Sauf pour une
	// carte que le serveur rend encore en chargement : la carte garderait sinon un instant le vide.
	$effect.pre(() => {
		const widgets = data.widgets;
		fresh = untrack(() =>
			Object.fromEntries(
				Object.entries(fresh).filter(([key]) => widgets[key]?.status === 'loading')
			)
		);
	});

	/**
	 * Rythme d'une carte : le sien si elle l'a choisi, sinon celui de son type (`node@pve-garage` suit `node`).
	 * @param {string} key
	 */
	const refreshOf = (key) => data.refresh[key] ?? data.refresh[typeOfKey(key)];

	/**
	 * Ce que la carte dit de son rythme, au survol de son titre et dans sa roue crantée.
	 * @param {any} slot
	 * @param {boolean} active
	 * @returns {import('#lib/ui/panel-context.js').CardRhythm | null}
	 */
	function rhythmFor(slot, active) {
		const seconds = refreshOf(slot.dataKey);
		if (!seconds) return null;
		return {
			seconds,
			own: slot.refresh,
			fallback: cardRefresh(slot.type, null, appearance.refreshRate),
			steps: refreshSteps(slot.type),
			show: !!appearance.showRefresh,
			updatedAt: () => updatedAtOf(fresh[slot.dataKey], data.widgets[slot.dataKey], loadedAt),
			set:
				active && data.edit.enabled && !editing
					? (refresh) => writeCard(slot, { cardRefresh: { type: slot.type, refresh } })
					: null
		};
	}

	/** @type {Record<string, number>} */
	const pollGen = {};
	/** @type {Record<string, AbortController>} */
	const pollControllers = {};

	/** @param {string} key Clé de données : le type, suivi des sources de la carte si elle en choisit. */
	async function poll(key) {
		if (document.hidden) return;
		const gen = (pollGen[key] = (pollGen[key] ?? 0) + 1);
		pollControllers[key]?.abort();
		const controller = (pollControllers[key] = new AbortController());
		try {
			const response = await fetch(`/api/widgets/${encodeURIComponent(key)}${location.search}`, {
				signal: controller.signal
			});
			if (response.ok && gen === pollGen[key]) {
				fresh[key] = { ...(await response.json()), receivedAt: Date.now() };
			}
		} catch {
			// Serveur injoignable ou requête annulée par un relevé plus récent.
		}
	}

	/** Après une impulsion ATX : la carte relit l'état, le temps que la machine s'allume ou s'éteigne. @param {string} key */
	function pollWhileChanging(key) {
		for (const seconds of [2, 5, 10, 20, 35, 55]) setTimeout(() => poll(key), seconds * 1000);
	}

	/** Bouton ↻ de Services : le serveur revérifie tout de suite, puis la carte Alertes suit. */
	async function recheckServices() {
		try {
			const response = await fetch('/api/services/recheck', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: '{}'
			});
			if (response.ok) {
				fresh.services = { ...(await response.json()), receivedAt: Date.now() };
			} else {
				editMessage = t('Revérification refusée (HTTP {status}).', { status: response.status });
			}
		} catch {
			// Serveur injoignable : la carte le dit déjà.
		}
		if (watched.split(',').includes('alerts')) await poll('alerts');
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
		const updatedAt = updatedAtOf(fresh[type], data.widgets[type], loadedAt);
		if (updatedAt === null) return null;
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
			const stale = staleKeys(
				keys,
				fresh,
				data.widgets,
				(key) => Number(refreshOf(key)),
				loadedAt,
				Date.now()
			);
			if (!stale.length) return;
			settlingUntil = Date.now() + SETTLE_MS;
			stale.forEach((type) => poll(type));
		});
		return () => timers.forEach(clearInterval);
	});

	/** Journal reçu en direct. @type {{ at: number, kind: string, text: string }[] | null} */
	let streamLines = $state(null);
	let streamUp = $state(true);
	let lost = $state(false);
	let lastContact = $state(Date.now());

	/** Ce qu'un rechargement perdrait : le brouillon du mode édition, un aperçu de réglage, un champ en cours. */
	function busyHere() {
		const focused = document.activeElement;
		return (
			editing ||
			arrangingServices ||
			quickLayout !== null ||
			Object.keys(preview.values).length > 0 ||
			focused instanceof HTMLInputElement ||
			focused instanceof HTMLTextAreaElement ||
			focused instanceof HTMLSelectElement ||
			(focused instanceof HTMLElement && focused.isContentEditable)
		);
	}

	// Config modifiée à chaud : la page se recharge d'elle-même. Ce relevé sert aussi de pouls :
	// s'il échoue plusieurs fois de suite, le serveur ne répond plus.
	onMount(() => {
		let failures = 0;
		const timer = setInterval(async () => {
			if (document.hidden) return;
			try {
				const { revision, version: served } = await (await fetch('/api/version')).json();
				failures = 0;
				lastContact = Date.now();
				lost = false;
				// Nouveau build : on recharge, mais jamais au milieu d'une édition, d'un aperçu ou d'une saisie.
				if (served && served !== build && !busyHere()) {
					location.reload();
					return;
				}
				if (revision !== data.configRevision) {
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
	// `?alerttest=1` : le bouton TESTER d'API et services. L'adresse le perd aussitôt, un rechargement ne le relance pas.
	onMount(() => {
		const url = new URL(location.href);
		if (!url.searchParams.has('alerttest')) return;
		toggleAlertTest();
		url.searchParams.delete('alerttest');
		goto(url, { shallow: true, replace: true });
	});
	/** La recherche dans la bibliothèque et son état ouvert/replié (ouvert par défaut en édition desktop). */
	let libraryQuery = $state('');
	let libraryOpen = $state(false);
	/** Dimensions actuelles de la fenêtre (affichées dans la barre d'édition avec le nombre de cases). */
	let viewport = $state({ w: 0, h: 0 });
	/** `?cards=<source>` : VOIR SES CARTES, dans les réglages d'une API. Attend que le plateau soit mesuré. @type {string | null} */
	let cardsWanted = $state(null);
	onMount(async () => {
		const url = new URL(location.href);
		const name = url.searchParams.get('cards');
		if (name === null) return;
		url.searchParams.delete('cards');
		// L'adresse le perd d'abord : le changement de desk qui suit la réécrit, un rechargement ne le relance pas.
		await goto(url, { shallow: true, replace: true });
		cardsWanted = name;
	});
	$effect(() => {
		if (cardsWanted === null || !plateauGrid) return;
		const name = cardsWanted;
		cardsWanted = null;
		untrack(() => libraryOn(name));
	});
	/** Le mode édition sur un desk à cartes, la bibliothèque ouverte sur les cartes d'une source. @param {string} name */
	async function libraryOn(name) {
		if (!data.edit.enabled || showOnboarding || stacked) return;
		// Un desk en étiquettes n'a pas de bibliothèque : le premier desk à cartes.
		if (deskViews[current]?.labels) {
			const index = desks.findIndex(
				(/** @type {any} */ _, /** @type {number} */ i) => !deskViews[i]?.labels
			);
			if (index < 0) return;
			await goToDesk(index);
		}
		if (!editing) startEditing();
		libraryQuery = name;
		libraryOpen = true;
		await tick();
	}
	/** Vus dans cette page, en attendant la réponse du serveur. @type {string[]} */
	let seenHere = $state([]);

	/** @param {string[]} ids */
	async function seeIncidents(ids) {
		const unique = [...new Set(ids)];
		seenHere = [...new Set([...seenHere, ...unique])];
		// Le test lancé depuis API et services s'arrête une fois vu : le rétablissement se joue aussi.
		if (unique.includes('test')) alertTest = false;
		const real = unique.filter((id) => id !== 'test');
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
		// Le serveur fait foi : on retire de `seenHere` ce que le serveur a bien acquitté (ou clos).
		const confirmed = new Set(
			real.filter((id) => {
				const current = alertList.find((/** @type {any} */ other) => other.id === id);
				return !current || current.seen;
			})
		);
		seenHere = seenHere.filter((other) => !confirmed.has(other));
	}

	const alertsWidget = $derived(fresh.alerts ?? data.widgets.alerts);
	const alertList = $derived(alertsWidget?.data?.alerts ?? []);
	/** Les incidents critiques en sourdine : le bandeau les tait. */
	const hushed = $derived(
		alertList.filter((/** @type {any} */ alert) => alert.severity === 'critical' && alert.muted)
			.length
	);

	/**
	 * Met une alerte, ou toutes (`*`), en sourdine jusqu'à `until`, ou la lève (`null`). Rend le refus du
	 * serveur, ou une chaîne vide.
	 * @param {string} id
	 * @param {number | null} until
	 */
	async function muteAlert(id, until) {
		const response = await fetch('/api/alerts/mute', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ id, until })
		}).catch(() => null);
		if (!response) return t('Serveur injoignable');
		if (!response.ok)
			return (
				(await response.text().catch(() => '')) ||
				t('Refusé ({status})', { status: response.status })
			);
		await poll('alerts');
		return '';
	}

	// Les incidents critiques réels, plus le serveur coupé et le test éventuel.
	const incidents = $derived.by(() => {
		if (showOnboarding) return [];
		const base = alertsWidget?.receivedAt ?? loadedAt;
		const list = alertList
			.filter((/** @type {any} */ alert) => alert.severity === 'critical' && !alert.muted)
			.map((/** @type {any} */ alert) => ({
				...alert,
				seen: alert.seen || seenHere.includes(alert.id),
				since: base - (alertsWidget?.age ?? 0) - (alert.ageMs ?? 0)
			}));
		if (lost) {
			list.unshift({
				id: 'server',
				title: t('Preemdesk ne répond plus'),
				meta: t('les données affichées ne sont plus à jour'),
				since: lastContact,
				fixed: true
			});
		}
		if (alertTest) {
			list.push({
				id: 'test',
				title: t("Test de l'alerte"),
				meta: t('incident fictif, lancé depuis les réglages'),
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

	// État partagé entre la liste (`AlertTab`) et le bouton d'en-tête (`AlertButton`).
	let alertOpen = $state(false);
	let alertPhase = $state(/** @type {'none' | 'live' | 'seen' | 'back'} */ ('none'));
	let alertLastSubject = $state('');
	let alertLeaving = $state(false);
	/** @type {HTMLButtonElement | undefined} */
	let alertTrigger = $state();
	const widgetSourceKinds = Object.fromEntries(
		Object.entries(CARD_SOURCES).map(([type, spec]) => [type, spec.kinds])
	);

	const sources = $derived(
		Object.values(data.widgets).map((widget) => /** @type {any} */ (widget).source)
	);
	const demoLabel = $derived(
		data.demoMode || (sources.length > 0 && sources.every((source) => source === 'mock'))
			? t('DONNÉES FACTICES')
			: sources.includes('mock')
				? t('EN PARTIE FACTICE')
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
		if (type === 'kvm') {
			return { ...props, admin: adminMode.unlocked, onsent: () => pollWhileChanging(key) };
		}
		return type === 'terminal'
			? { ...props, linkUp: streamUp && !lost, kiosk: !!data.kiosk }
			: props;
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
			const cams = widget.data.cams.map((/** @type {any} */ { id, name, recent }) => ({
				id,
				name,
				recent,
				hidden: true
			}));
			return { ...widget, data: { ...widget.data, cams, event: null } };
		}
		if (type === 'cameras' && widget.source === 'mock') {
			return { ...widget, data: { ...widget.data, event: live.state.cameraEvent } };
		}
		return widget;
	}

	/** Entrée dans la recherche : ouvre le premier service trouvé. */
	function openFirstMatch() {
		const href = searchTarget(query, appearance.webSearch, (text) => {
			const services = data.widgets.services?.data?.services ?? [];
			const matches = filterServices(services, { query: text });
			const needle = normalize(text);
			const [first] = sortServices(matches, appearance.serviceSort, data.serviceOrder);
			// À défaut d'un service, le premier lien de la carte Liens dont le nom répond.
			const link = /** @type {any[]} */ ((fresh.links ?? data.widgets.links)?.data?.groups ?? [])
				.flatMap((group) => group.items)
				.find((item) => normalize(item.name).includes(needle));
			return first?.href ?? link?.href;
		});
		if (href) window.open(href, '_blank', 'noopener,noreferrer');
	}

	/** Accès rapide multi-desks affiché sous la recherche. */
	const searchHits = $derived.by(() => {
		const needle = normalize(query);
		if (!needle) return [];
		/** @type {{ id: string, label: string, sub?: string, href?: string, onclick?: () => void }[]} */
		const hits = [];
		const services = data.widgets.services?.data?.services ?? [];
		for (const item of services) {
			if (normalize(item.name).includes(needle) || normalize(item.group).includes(needle)) {
				hits.push({
					id: `svc:${item.name}`,
					label: item.name,
					sub: item.group || t('Service'),
					href: item.href
				});
			}
			if (hits.length >= 5) break;
		}
		for (let i = 0; i < desks.length && hits.length < 8; i++) {
			const deskItem = desks[i];
			const widgets = deskItem.desktop?.widgets ?? [];
			for (const slot of widgets) {
				const meta = WIDGETS[slot.type]?.meta;
				const label = meta?.title ?? slot.type;
				if (normalize(label).includes(needle) || normalize(deskItem.name).includes(needle)) {
					hits.push({
						id: `card:${deskItem.id}:${slot.type}`,
						label: label.toUpperCase(),
						sub: deskItem.name,
						onclick: () => {
							query = '';
							goToDesk(i);
						}
					});
					break;
				}
			}
		}
		return hits.slice(0, 8);
	});

	/** Brouillon du mode édition, rien n'est écrit avant ENREGISTRER. @type {any} */
	let draft = $state(null);
	/** Les desks en cours d'édition. Celui qui est affiché vit dans `draft`. @type {any[]} */
	let parked = $state([]);
	const editing = $derived(draft !== null);

	/** Une carte Terminal en direct est là, ou vient d'être posée en édition (relevée, pas encore écrite). */
	const terminalLive = $derived(
		(data.widgets.terminal ?? (editing ? fresh.terminal : null))?.source === 'live'
	);

	// Un seul flux, tant que la carte est là : l'effet ne suit que ce oui ou non, pas chaque relevé.
	$effect(() => {
		if (!terminalLive) return;
		// Le premier rendu ne l'a pas attendu (journal froid, au redémarrage) : sans relevé à son rythme,
		// il resterait en « Synchronisation… ». On le demande une fois ; le flux fait le reste.
		if (untrack(() => data.widgets.terminal?.status) === 'loading') poll('terminal');
		const source = new EventSource('/api/stream');
		source.onopen = () => (streamUp = true);
		source.onerror = () => (streamUp = false);
		source.onmessage = (event) => {
			const { reset, lines } = JSON.parse(event.data);
			streamLines = reset ? lines : [...(streamLines ?? []), ...lines].slice(-MAX_STREAM_LINES);
		};
		return () => {
			source.close();
			// Remise plus tard, la carte ne repart ni des vieilles lignes ni d'un lien coupé.
			streamLines = null;
			streamUp = true;
		};
	});
	/** @type {'desktop' | 'wide'} */
	let scope = $state('desktop');
	/** @type {{ services: Record<string, string>, providers: Record<string, string> }} */
	let severities = $state({ services: {}, providers: {} });
	/** Ordre des services en cours de choix, rien tant qu'on n'y a pas touché. @type {string[] | null} */
	let serviceOrderDraft = $state(null);
	/** Les tuiles de la carte Services s'attrapent. Le reste du desk ne bouge pas. */
	let arrangingServices = $state(false);
	/** La carte Services en cours de réorganisation, pour poser `sort: 'custom'` sur elle seule. @type {any} */
	let arrangingServicesSlot = $state(null);
	/** La carte activée au doigt ; `null` sans carte active. @type {string | null} */
	let touchedKey = $state(null);
	$effect(() => {
		// Une carte d'un autre desk peut porter la même clé : changer de desk la désactive.
		void current;
		touchedKey = null;
	});

	/**
	 * Au doigt, le premier tap active la carte sans toucher à ce qu'elle contient : un tap maladroit en
	 * faisant défiler n'ouvre rien, et la carte active lance ses défilements. Le clavier passe toujours.
	 * @param {MouseEvent} event
	 * @param {string} key
	 */
	function touchCard(event, key) {
		if (editing || arrangingServices || event.detail === 0 || key === touchedKey) return;
		if (!matchMedia('(hover: none)').matches) return;
		event.preventDefault();
		event.stopPropagation();
		touchedKey = key;
	}

	/** @typedef {{ id: number, url: string, name: string, attempt: number, loaded: boolean }} FrameTab */
	const MAX_FRAME_TABS = 6;
	let nextFrameId = 1;
	/** Onglets ouverts dans le navigateur intégré (vivants même réduits). @type {FrameTab[]} */
	let frameTabs = $state([]);
	/** @type {number | null} */
	let activeFrameId = $state(null);
	let frameOpen = $state(false);

	/** @param {string} url @param {Element | null} [link] */
	function frameNameOf(url, link = null) {
		try {
			const parsed = new URL(url);
			const demoMatch = /^\/demo\/([a-z0-9-]+)$/i.exec(parsed.pathname);
			if (demoMatch) return demoMatch[1].toUpperCase();
			const rawLabel =
				link?.getAttribute('aria-label') ||
				link?.querySelector('.name, .xl-name, b')?.textContent?.trim() ||
				link?.textContent?.trim() ||
				'';
			const clean = rawLabel
				.replace(/\s+\d+(?:[.,]\d+)?\s*(?:ms|s)\b/gi, '')
				.replace(/\s+/g, ' ')
				.trim();
			if (clean && clean.length <= 22 && !/^https?:\/\//i.test(clean)) return clean.toUpperCase();
			const host = parsed.hostname;
			return /^[\d.]+$/.test(host) ? host : host.split('.')[0].toUpperCase();
		} catch {
			return 'WEB';
		}
	}

	/** @param {string} url @param {Element | null} [link] */
	function openFrameTab(url, link = null) {
		const existing = frameTabs.find((tab) => tab.url === url);
		if (existing) {
			activeFrameId = existing.id;
			frameOpen = true;
			playUi('open');
			return;
		}
		const tab = {
			id: nextFrameId++,
			url,
			name: frameNameOf(url, link),
			attempt: 0,
			loaded: false
		};
		const kept = frameTabs.length >= MAX_FRAME_TABS ? frameTabs.slice(1) : frameTabs;
		frameTabs = [...kept, tab];
		activeFrameId = tab.id;
		frameOpen = true;
		playUi('open');
	}

	/** @param {number} id */
	function closeFrameTab(id) {
		const next = frameTabs.filter((tab) => tab.id !== id);
		frameTabs = next;
		if (!next.length) {
			activeFrameId = null;
			frameOpen = false;
		} else if (activeFrameId === id) {
			activeFrameId = next[next.length - 1].id;
		}
		playUi('close');
	}

	function minimizeFrame() {
		if (!frameOpen) return;
		frameOpen = false;
		playUi('close');
	}

	function closeAllFrames() {
		frameTabs = [];
		activeFrameId = null;
		frameOpen = false;
		playUi('close');
	}

	$effect(() => {
		setUiSound(appearance.uiSound);
	});

	/**
	 * Un lien de service, dans une carte ou une alerte, s'ouvre dans la page si le réglage le demande.
	 * Ctrl, Maj ou le clic du milieu gardent le nouvel onglet ; les liens écrits dans une note aussi.
	 * @param {MouseEvent} event
	 */
	function openInFrame(event) {
		if (!appearance.frameLinks || editing || event.defaultPrevented) return;
		if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
			return;
		const link = /** @type {Element} */ (event.target).closest?.('a[target="_blank"][href]');
		if (!link || link.hasAttribute('data-external') || !link.closest('[data-slot], .alert-root'))
			return;
		const url = /** @type {HTMLAnchorElement} */ (link).href;
		if (!canFrame(url, location.protocol, data.frameRefused)) return;
		event.preventDefault();
		openFrameTab(url, link);
	}

	/** Un tap hors de la carte active la désactive. @param {MouseEvent} event */
	function leaveTouchedCard(event) {
		if (touchedKey === null) return;
		const card = /** @type {Element} */ (event.target).closest?.('[data-slot]');
		if (/** @type {HTMLElement | null} */ (card)?.dataset.key !== touchedKey) touchedKey = null;
	}
	let savingServiceOrder = $state(false);
	let arrangeMessage = $state('');
	let configErrorsHidden = $state(false);
	let welcomeDismissed = $state(
		typeof sessionStorage !== 'undefined' &&
			sessionStorage.getItem('preemdesk:welcome-dismissed') === '1'
	);
	function dismissWelcome() {
		welcomeDismissed = true;
		try {
			sessionStorage.setItem('preemdesk:welcome-dismissed', '1');
		} catch {
			// Navigation privée ou stockage coupé : masqué pour cette vue.
		}
	}
	let coachDismissed = $state(
		typeof window !== 'undefined' &&
			typeof localStorage?.getItem === 'function' &&
			localStorage.getItem('preemdesk:coach-done') === '1'
	);
	function dismissCoach() {
		coachDismissed = true;
		try {
			localStorage.setItem('preemdesk:coach-done', '1');
		} catch {
			// Stockage coupé : masqué pour cette vue.
		}
	}
	/** Disposition du desk affiché, le temps d'un choix d'onglets hors du mode édition. @type {any} */
	let quickLayout = $state(null);
	let saving = $state(false);
	let editMessage = $state('');
	let settingsMessage = $state('');
	/** Élément de chaque desk, par rang. @type {HTMLElement[]} */
	let deskElements = $state([]);
	/** @type {HTMLElement | undefined} */
	let shell = $state();
	const MOBILE_MAX_WIDTH = 1180;
	/** La machine choisie d'un clic, la même dans Topologie et dans Flux. */
	let pickedNode = $state(/** @type {string | null} */ (null));
	const nodePick = createNodePick((id) => (pickedNode = id));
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
	let holdTable = $state(false);
	/** Finit le geste en cours. @type {((kept: boolean) => void) | undefined} */
	let endGesture;
	setContext(PLATEAU_GESTURE, {
		get held() {
			return holdTable;
		}
	});

	function fitTable() {
		if (holdTable || !sheet) return;
		viewport = { w: innerWidth, h: innerHeight };
		barHeight = document.getElementById('edit-bar')?.offsetHeight ?? 0;
		if (innerWidth <= MOBILE_MAX_WIDTH) {
			table = null;
			return;
		}
		const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
		// La bibliothèque dockée à droite prend sa largeur : `offsetWidth` ignore la translation d'entrée.
		const library = document.getElementById('edit-library');
		const libraryAside =
			libraryOpen && !deskViews[current]?.labels && library ? library.offsetWidth + rem : 0;
		table = fitSheet(
			{ width: sheet.offsetWidth, height: sheet.offsetHeight },
			{ width: innerWidth, height: innerHeight },
			barHeight,
			TABLE_MARGIN_REM * rem,
			libraryAside
		);
	}

	const holdGesture = () => (holdTable = true);
	function releaseGesture() {
		holdTable = false;
		fitTable();
		if (editing && !appearance.smallCards) {
			tick().then(() => requestAnimationFrame(() => !holdTable && fitContents()));
		}
	}

	/** En édition, le desk se pose entier sous la barre, à l'identique, et reprend sa place en sortant. */
	$effect(() => {
		const _open = libraryOpen;
		const _labels = !!deskViews[current]?.labels;
		void _open;
		void _labels;
		if (!editing || !sheet) {
			table = null;
			return;
		}
		let raf = 0;
		const schedule = () => {
			cancelAnimationFrame(raf);
			raf = requestAnimationFrame(fitTable);
		};
		tick().then(fitTable);
		const observer = new ResizeObserver(schedule);
		observer.observe(sheet);
		const bar = document.getElementById('edit-bar');
		if (bar) observer.observe(bar);
		addEventListener('resize', schedule);
		return () => {
			cancelAnimationFrame(raf);
			observer.disconnect();
			removeEventListener('resize', schedule);
		};
	});

	/** Les desks : ceux du brouillon en édition, avec leur nom, sinon ceux de la config. */
	const desks = $derived(editing ? parked : data.layouts.desks);
	let wantedDesk = $state(
		untrack(() => {
			const at = data.layouts.desks.findIndex((/** @type {any} */ d) => d.id === data.deskId);
			return at === -1 ? landingDesk(data.layouts.desks) : at;
		})
	);
	const current = $derived(Math.min(wantedDesk, desks.length - 1));
	const desk = $derived(deskElements[current]);
	const currentId = $derived(desks[current]?.id);
	// Mémorise la vue active (desk ou PULSE) pour y revenir en quittant /settings ou /panels.
	$effect(() => {
		if (!desks.length) return;
		rememberDesk(current === landingDesk(desks) ? null : currentId);
	});
	/** L'ordre de l'en-tête : la vue en étiquettes (POULS) en tête, l'onglet 0. */
	const order = $derived(deskOrder(desks));
	/** Desks déjà visités : un desk ne se monte qu'à la première visite. */
	let visited = $state(untrack(() => [wantedDesk]));
	/** Pendant le glissement, le desk qui part est superposé à celui qui arrive. @type {{ from: number, to: number } | null} */
	let sliding = $state(null);
	/** Le desk quitté reste éveillé jusqu'à la fin du glitch : sa mise en veille se fait au repos. @type {number | null} */
	let awakeLeaving = $state(null);
	let deskTransition = 0;
	/** @type {ReturnType<typeof setTimeout> | null} */
	let settleTimer = null;
	/** Le desk demandé, le temps que son onglet s'affiche actif avant le travail des cartes. @type {number | null} */
	let opening = $state(null);
	/** @type {HTMLElement | undefined} */
	let track = $state();

	let plateauBox = $state({ width: 0, height: 0, rem: 16 });
	let windowWidth = $state(0);
	// La carte Topologie propose la détection quand le YAML peut s'écrire.
	setContext(CONFIG_EDITS, {
		get enabled() {
			return data.edit.enabled;
		},
		/** @param {Record<string, unknown>} edits */
		save: async (edits) => {
			const problem = await postEdits(edits);
			if (!problem) await invalidateAll();
			return problem;
		}
	});
	setContext(TOPOLOGY_DETECT, {
		get enabled() {
			return data.edit.enabled;
		}
	});

	/**
	 * Le plateau est la seule disposition. Une disposition encore en colonnes, écrite à la main ou d'avant
	 * le plateau, s'y convertit à l'affichage ; elle passe au format plateau en l'enregistrant.
	 */
	const plateauWanted = true;
	/**
	 * Le desk affiché est-il sur le plateau ? Sur grand écran, toujours ; sur un écran étroit, seulement
	 * si sa disposition y tient sans passer sous les minimums (sinon, la pile habituelle). En édition,
	 * toujours : c'est là qu'on crée la disposition d'un petit écran.
	 */
	const plateauOn = $derived.by(() => plateauWanted && Boolean(deskViews[current]?.onBoard));
	/**
	 * L'en-tête en bas : le bandeau passe en haut, l'onglet d'alerte monte du bas. Pas dans la pile d'un
	 * écran étroit : elle défile, et son en-tête reste en haut.
	 */
	const headerLow = $derived.by(
		() => !stacked && (editing ? draft?.header?.side : data.layouts.header?.side) === 'bottom'
	);

	/**
	 * La disposition de cet écran, en édition : sa taille, et de quoi la vider ou l'oublier.
	 */
	const screenBar = $derived.by(() => {
		const item = editing ? parked[current] : null;
		const layout = draft?.[scope];
		if (!item?.variants || !layout?.plateau || deskViews[current]?.labels) return null;
		const { cols, rows } = layout.plateau;
		/** @type {{ label: string, onclick: () => void, pressed?: boolean, confirm?: boolean }[]} */
		const actions = [
			{
				label: t('VIDER'),
				confirm: true,
				onclick: () => {
					updateDraft((current) => ({ ...current, widgets: [] }));
					editMessage = t('Plateau vidé : ajoute les cartes voulues depuis la bibliothèque.');
				}
			}
		];
		if (typeof item.target === 'number' && item.target > 0) {
			actions.push({
				label: t('OUBLIER'),
				pressed: item.forget,
				onclick: () => {
					item.forget = !item.forget;
					editMessage = item.forget
						? t(
								"La disposition de cet écran ({cols} × {rows}) sera retirée à l'enregistrement : il reprendra la plus proche.",
								{ cols, rows }
							)
						: t('La disposition de cet écran est gardée.');
				}
			});
		}
		const res = viewport.w && viewport.h ? `${viewport.w}×${viewport.h}` : '';
		const grid = `${cols}×${rows}`;
		const screenPx =
			typeof screen !== 'undefined' && screen.width && screen.height
				? ` · ${t('écran {w}×{h}', { w: screen.width, h: screen.height })}`
				: '';
		return {
			label: res ? `${res} · ${grid}` : t('ÉCRAN {cols} × {rows}', { cols, rows }),
			badge: item.target === 'new' ? t('NOUVEAU') : undefined,
			title: res
				? t('Fenêtre : {w}×{h} px · Grille : {cols}×{rows} cases', {
						w: viewport.w,
						h: viewport.h,
						cols,
						rows
					}) + screenPx
				: t('Grille : {cols}×{rows} cases', { cols, rows }),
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
	 * Où les chaînes de l'en-tête s'aimantent : les bords du plateau et ceux de ses cartes, en abscisses à
	 * l'écran.
	 */
	function headerSnapLines() {
		const shown = /** @type {HTMLElement | null | undefined} */ (desk?.querySelector('.plateau'));
		if (!shown) return { starts: [], ends: [] };
		const box = shown.getBoundingClientRect();
		// Les bords des cartes aussi : un bloc s'aligne sur la carte posée sous lui.
		const cells = [...shown.querySelectorAll('.plateau-cell')].map((cell) =>
			cell.getBoundingClientRect()
		);
		const unique = (/** @type {number[]} */ xs) => [...new Set(xs)];
		return {
			starts: unique([box.left, ...cells.map((rect) => rect.left)]),
			ends: unique([box.right, ...cells.map((rect) => rect.right)])
		};
	}

	/** L'adresse dit le desk affiché : elle se recharge et se partage telle quelle. @param {number} index */
	function syncDeskUrl(index) {
		const url = new URL(location.href);
		if (index === landingDesk(desks)) url.searchParams.delete('desk');
		else url.searchParams.set('desk', desks[index].id);
		goto(url, { shallow: true, replace: true });
	}

	/** Monte un desk, encore caché. Dès l'appui sur son onglet : le clic trouve les cartes prêtes. @param {number} index */
	function mountDesk(index) {
		if (!visited.includes(index)) visited = [...visited, index];
	}

	/** L'image suivante est à l'écran ; un onglet en arrière-plan n'en a pas, on ne l'attend pas longtemps. */
	const painted = () =>
		new Promise((done) => {
			requestAnimationFrame(() => setTimeout(done));
			setTimeout(done, 100);
		});

	/**
	 * Change de desk : les deux desks glissent par transform sans changer la géométrie de la piste,
	 * puis les cartes et leurs socles glitchent une fois presque posés. Mise en veille et URL au repos.
	 * @param {number} index
	 */
	async function goToDesk(index) {
		if (index < 0 || index >= desks.length || index === current || sliding || opening !== null)
			return;
		const gen = ++deskTransition;
		if (settleTimer !== null) {
			clearTimeout(settleTimer);
			settleTimer = null;
		}
		// L'onglet répond d'abord : monter ou réveiller un desk chargé bloque la page un instant.
		opening = index;
		await painted();
		opening = null;
		if (index >= desks.length || gen !== deskTransition) return;
		const from = current;
		playUi('desk', { dir: order.indexOf(index) > order.indexOf(from) ? 1 : -1 });
		if (editing) {
			parkDraft();
			loadDraft(index);
		}
		mountDesk(index);
		wantedDesk = index;

		const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
		if (!appearance.animations || reduced) {
			awakeLeaving = null;
			syncDeskUrl(index);
			await tick();
			return;
		}
		awakeLeaving = from;
		sliding = { from, to: index };
		await tick();
		if (gen !== deskTransition) return;

		const fromEl = deskElements[from];
		const toEl = deskElements[index];
		const visibleSections = () =>
			[
				...(toEl?.querySelectorAll(
					'section.cw-panel, section.bio, section.cw-socle, section.manager'
				) ?? [])
			].filter((el) => !el.closest('[popover], dialog, [hidden], .asleep'));
		for (const section of visibleSections()) resetGlitch(section);

		const forward = order.indexOf(index) > order.indexOf(from);
		const slideOpts = /** @type {KeyframeAnimationOptions} */ ({
			duration: SLIDE_MS,
			easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
			fill: 'forwards'
		});
		const enter = toEl?.animate(
			[{ transform: `translateX(${forward ? '100%' : '-100%'})` }, { transform: 'translateX(0)' }],
			slideOpts
		);
		const leave = fromEl?.animate(
			[{ transform: 'translateX(0)' }, { transform: `translateX(${forward ? '-100%' : '100%'})` }],
			slideOpts
		);

		// Un onglet en arrière-plan n'avance pas ses animations : le glissement ne reste jamais suspendu.
		await Promise.race([
			Promise.all([enter?.finished, leave?.finished]).catch(() => {}),
			new Promise((done) => setTimeout(done, SLIDE_MS + 200))
		]);
		if (gen !== deskTransition) {
			enter?.cancel();
			leave?.cancel();
			return;
		}
		sliding = null;
		await tick();
		enter?.cancel();
		leave?.cancel();

		// Le glitch démarre à l'arrivée (cartes en place), dès que la page est fluide (2 images < 50 ms, max 300 ms).
		let glitchMs = 0;
		if (appearance.glitches) {
			await waitSmooth(300);
			if (gen !== deskTransition) return;
			glitchMs = glitchSections(visibleSections());
		}

		// Mise en veille du desk quitté et écriture de l'URL après le glitch, quand la page est au repos.
		settleTimer = setTimeout(() => {
			settleTimer = null;
			if (gen !== deskTransition) return;
			syncDeskUrl(index);
			settleTimer = setTimeout(() => {
				settleTimer = null;
				if (gen !== deskTransition) return;
				awakeLeaving = null;
			}, 80);
		}, glitchMs + 60);
	}

	/** @param {KeyboardEvent} event */
	function onDeskKey(event) {
		if (event.defaultPrevented) return;
		const target = /** @type {HTMLElement} */ (event.target);
		if (editing && (event.ctrlKey || event.metaKey) && !event.altKey) {
			if (target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
			const key = event.key.toLowerCase();
			if (key === 'z' && !event.shiftKey) {
				event.preventDefault();
				undoDraft();
				return;
			}
			if (key === 'y' || (key === 'z' && event.shiftKey)) {
				event.preventDefault();
				redoDraft();
				return;
			}
			return;
		}
		if (event.altKey || event.ctrlKey || event.metaKey) return;
		if (arrangingServices) {
			if (event.key === 'Escape' && !savingServiceOrder && !target.closest?.('[popover]')) {
				stopArranging();
			}
			return;
		}
		const delta = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
		// 0 à 9 : le desk de ce numéro dans l'en-tête (0, la vue en étiquettes), hors du mode édition.
		const number = /^[0-9]$/.test(event.key) && !editing ? Number(event.key) : null;
		if (!delta && number === null) return;
		if (target.closest?.('input, textarea, select, [role="slider"], [role="separator"], [popover]'))
			return;
		if (number !== null) {
			const index = deskNumbers(desks).indexOf(number);
			if (index !== -1) goToDesk(index);
			return;
		}
		goToBeside(delta);
	}

	/** Le desk voisin dans l'ordre de l'en-tête. @param {number} delta -1 ou 1 */
	function goToBeside(delta) {
		const next = order[order.indexOf(current) + delta];
		if (next !== undefined) goToDesk(next);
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
			goToBeside(dx < 0 ? 1 : -1);
		}
	}

	/** Carte attrapée : sa place reste marquée dans l'aperçu. @type {string | null} */
	let draggingKey = $state(null);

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
			// L'ancienne disposition de grand écran n'est plus lue : elle reste telle quelle dans le fichier.
			wide: null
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
		const { cards } = onPlateau(columns, layout, plateauGrid, isFillType);
		const widgets = [...cards]
			.sort((a, b) => a.index - b.index)
			.map((card) => {
				const { col, row, span, grow, height, beside, x, y, w, h, ...rest } =
					layout.widgets[card.index];
				return { ...rest, x: card.x, y: card.y, w: card.w, h: card.h };
			});
		return { plateau: { cols: plateauGrid.cols, rows: plateauGrid.rows }, widgets };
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
			const rem = rootRem();
			const next = { width: node.clientWidth, height: node.clientHeight, rem };
			if (
				next.width !== plateauBox.width ||
				next.height !== plateauBox.height ||
				next.rem !== plateauBox.rem
			) {
				plateauBox = next;
			}
		};
		let raf = 0;
		const schedule = () => {
			cancelAnimationFrame(raf);
			raf = requestAnimationFrame(read);
		};
		const observer = new ResizeObserver((entries) => {
			if (!on || sliding) return;
			const rect = entries[0]?.contentRect;
			if (
				rect &&
				innerWidth > MOBILE_MAX_WIDTH &&
				Math.round(rect.width) === plateauBox.width &&
				Math.round(rect.height) === plateauBox.height
			) {
				return;
			}
			schedule();
		});
		observer.observe(node);
		read();
		addEventListener('resize', schedule);
		return {
			/** @param {boolean} value */
			update(value) {
				on = value;
				if (!value) return;
				// Sur ordinateur, la taille du plateau ne change pas d'un desk à l'autre.
				if (plateauBox.width && innerWidth > MOBILE_MAX_WIDTH) return;
				schedule();
			},
			destroy() {
				cancelAnimationFrame(raf);
				observer.disconnect();
				removeEventListener('resize', schedule);
			}
		};
	}

	const deskViews = $derived(
		desks.map((/** @type {any} */ item, /** @type {number} */ i) => {
			// `quickLayout` avant `current` : sinon, changer de desk recalcule la disposition de tous.
			const chosen = editing
				? i === current
					? draft[scope]
					: item.desktop
				: (quickLayout && i === current ? quickLayout : null) || item.desktop;
			// Hors édition, l'écran prend la disposition la plus proche de sa taille : la principale ou
			// l'un de ses écrans.
			const variants = [chosen, ...(chosen?.screens ?? [])];
			const variant =
				!editing && plateauWanted && plateauGrid
					? Math.max(0, pickVariant(variants, plateauGrid))
					: 0;
			const { screens, ...picked } = variants[variant] ?? chosen;
			// L'ordre du desk sur téléphone, sinon l'ordre commun.
			const layout = {
				...picked,
				mobile: item.mobile ?? (editing ? draft.mobile : data.layouts.mobile)
			};
			const columns = resolveLayout(layout, appearance);
			// Un desk en étiquettes n'a pas de plateau : ses cartes vivent dans le dock et la scène.
			const plateau =
				plateauWanted && shownGrid && !item.labels
					? onPlateau(columns, layout, shownGrid, isFillType)
					: null;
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
				// Sur un écran étroit sans disposition à sa taille : les cartes en pile, dans l'ordre mobile.
				stack: columns.flatMap((column) => [
					...column.main,
					...column.bottom,
					...(column.band ? [column.band] : [])
				]),
				plateau,
				onBoard,
				labels: item.labels ?? null
			};
		})
	);
	const liveLayout = $derived(deskViews[current].layout);
	/**
	 * Guide pas-à-pas après la 1re source branchée, tant que le premier desk (1 DESK) est vide.
	 * S'éteint automatiquement dès qu'une carte est enregistrée ou si l'utilisateur clique Passer.
	 */
	const coachStep = $derived.by(() => {
		if (
			showOnboarding ||
			data.demoMode ||
			data.kiosk ||
			data.emptyInstance ||
			!data.edit.enabled ||
			coachDismissed
		) {
			return null;
		}
		const firstDesk = data.layouts.desks[0];
		if (!firstDesk || (firstDesk.desktop.widgets?.length ?? 0) > 0) return null;

		const view = deskViews[current];
		const cardCount = view?.onBoard
			? (view.plateau?.cards?.length ?? 0)
			: (view?.stack?.length ?? 0);
		const firstSource = data.edit.sources?.[0]?.name;

		if (view?.labels && !editing) {
			return {
				step: 1,
				total: 4,
				selector: '[data-coach="first-desk"]',
				title: t('Ton premier desk est prêt'),
				body: t('Clique sur cet onglet pour ouvrir ton plateau et y disposer tes cartes librement.')
			};
		}
		if (!editing && cardCount === 0) {
			return {
				step: 2,
				total: 4,
				selector: '[data-coach="edit-mode"]',
				title: t('Passe en mode édition'),
				body: t('Clique ici pour déverrouiller le plateau et ajouter tes premières cartes.')
			};
		}
		if (editing && cardCount === 0) {
			if (libraryOpen) return null;
			return {
				step: 3,
				total: 4,
				selector: '[data-coach="edit-library"]',
				title: t('Ouvre la bibliothèque'),
				body: firstSource
					? t('Choisis la carte de ta source ({name}) pour la poser sur le plateau.', {
							name: firstSource
						})
					: t('Choisis ta première carte dans la bibliothèque pour la poser sur le plateau.')
			};
		}
		if (editing && cardCount > 0) {
			return {
				step: 4,
				total: 4,
				selector: '[data-coach="edit-save"]',
				title: t('Enregistre ton desk'),
				body: t(
					'Déplace ou redimensionne ta carte, puis clique sur Enregistrer pour écrire preemdesk.yaml.'
				)
			};
		}
		return null;
	});
	/**
	 * L'onglet ALERTE est sur tous les desks. L'en-tête ne lit que le nom de l'hôte, au chargement : le
	 * relever ici doublait une carte qui nomme sa source (`node` et `node@proxmox`).
	 */
	const watched = $derived(
		[
			...new Set([
				...visibleTypes(liveLayout),
				...(data.widgets.alerts ? ['alerts'] : []),
				// Un bandeau masqué ne coûte plus rien.
				...(appearance.ticker && data.widgets.ticker ? ['ticker'] : []),
				...(headerWeather ? ['weather'] : [])
			])
		]
			.sort()
			.join()
	);

	/**
	 * Ordre mobile éditable : les widgets connus de la config, puis ceux qu'elle n'a pas classés.
	 * @param {string[]} order
	 * @param {{ type: string, sources?: string[] }[]} widgets
	 */
	function mobileOrder(order, widgets) {
		const known = order.filter((key) => WIDGETS[typeOfKey(key)]);
		const placed = widgets.map((widget) => mobileKey(widget));
		return [...new Set([...known, ...placed])];
	}

	/** @param {any} value */
	const copy = (value) => value && JSON.parse(JSON.stringify(value));
	let editHistory = $state(createHistory());
	const historyKey = $derived(editing && parked[current] ? `${parked[current].id}:${scope}` : '');

	/**
	 * @param {any} before
	 * @param {any} after
	 */
	function pushEditHistory(before, after) {
		if (!historyKey) return;
		editHistory = recordChange(editHistory, historyKey, before, after);
	}

	async function applyRestoredDraft(/** @type {any} */ value, /** @type {string} */ msg) {
		await updateDraft(() => copy(value), false);
		editMessage = msg;
		playUi('drop');
	}

	function undoDraft() {
		if (!editing || !historyKey || !draft?.[scope]) return;
		const res = undoHistory(editHistory, historyKey, draft[scope]);
		if (!res) return;
		editHistory = res.state;
		applyRestoredDraft(res.value, t('Modification annulée (Ctrl+Z).'));
	}

	function redoDraft() {
		if (!editing || !historyKey || !draft?.[scope]) return;
		const res = redoHistory(editHistory, historyKey, draft[scope]);
		if (!res) return;
		editHistory = res.state;
		applyRestoredDraft(res.value, t('Modification rétablie (Ctrl+Y).'));
	}

	function startEditing() {
		editHistory = createHistory();
		playUi('open');
		scrollTo(0, 0);
		viewport = { w: innerWidth, h: innerHeight };
		const targetIndex = Math.min(wantedDesk, data.layouts.desks.length - 1);
		libraryOpen = innerWidth > MOBILE_MAX_WIDTH && !deskViews[targetIndex]?.labels;
		parked = copy(data.layouts.desks);
		// Sur le plateau, chaque desk s'édite au format plateau, à la taille de cet écran.
		if (plateauWanted && plateauGrid) {
			let screenNotice = false;
			parked = parked.map((/** @type {any} */ item) => editableScreen(item));
			const shown = parked[Math.min(wantedDesk, parked.length - 1)];
			if (shown.target === 'new') {
				screenNotice = true;
				editMessage = shown.desktop.widgets.length
					? t(
							"Cet écran ({cols} × {rows} cases) n'a pas encore sa disposition : tu pars de la plus proche, à l'échelle. Elle s'enregistrera pour les écrans de cette taille.",
							{ cols: plateauGrid.cols, rows: plateauGrid.rows }
						)
					: t(
							"Ta disposition ne tient pas sur cet écran ({cols} × {rows} cases) : tu pars d'un plateau vide. Ajoute les cartes voulues depuis la bibliothèque.",
							{ cols: plateauGrid.cols, rows: plateauGrid.rows }
						);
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
			scope = 'desktop';
			severities = { services: {}, providers: {} };
			quickLayout = null;
			stopArranging();
			if (screenNotice) return;
			editMessage = plateauOn
				? t(
						'Attrape une carte pour la déplacer, tire un de ses bords pour la redimensionner : ses voisines suivent.'
					)
				: t('Attrape une carte ; sur le bord d’une autre, elle se place à côté.');
			return;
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
		scope = 'desktop';
		severities = { services: {}, providers: {} };
		quickLayout = null;
		stopArranging();
		editMessage = plateauOn
			? t(
					'Attrape une carte pour la déplacer, tire un de ses bords pour la redimensionner : ses voisines suivent.'
				)
			: t('Attrape une carte ; sur le bord d’une autre, elle se place à côté.');
	}

	function stopEditing(silent = false, targetDeskId = undefined) {
		endGesture?.(false);
		if (!silent) playUi('close');
		editHistory = createHistory();
		libraryOpen = false;
		draft = null;
		parked = [];
		const targetIdx = targetDeskId
			? data.layouts.desks.findIndex((/** @type {any} */ item) => item.id === targetDeskId)
			: -1;
		wantedDesk = targetIdx !== -1 ? targetIdx : Math.min(wantedDesk, data.layouts.desks.length - 1);
		visited = [...new Set([...visited, wantedDesk])];
		syncDeskUrl(wantedDesk);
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
		const number = parked.filter((/** @type {any} */ item) => !item.labels).length + 1;
		const fresh = newDesk(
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
		editMessage = t(
			'Nouveau desk : Alertes et Terminal y sont déjà, la bibliothèque propose le reste.'
		);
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
		const editable = parked
			.map((/** @type {any} */ d, /** @type {number} */ idx) => (!d.labels && idx > 0 ? idx : -1))
			.filter((/** @type {number} */ idx) => idx !== -1);
		const pos = editable.indexOf(index);
		const to = pos === -1 ? -1 : editable[pos + delta];
		if (to === undefined || to < 1 || to >= parked.length) return;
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
		if (index < 1 || parked[index]?.labels) return;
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
		editMessage = t('{name} supprimé du brouillon : ANNULER le rétablit.', { name });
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
		const before = editing ? copy(draft[scope]) : null;
		const next = change(tabsLayout, chosenTabsIndex);
		if (editing) {
			draft[scope] = next;
			pushEditHistory(before, next);
		} else quickLayout = next;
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
		await Promise.all(['topology', 'flow', 'services', 'alerts'].map((type) => poll(type)));
		return null;
	}

	/**
	 * Déclare un service, un conteneur ou un invité comme volontairement éteint (depuis Alertes, Services ou le
	 * biomoniteur), ou ne le déclare plus (`on` faux).
	 * @param {string} id
	 * @param {boolean} [on]
	 * @returns {Promise<string | null>}
	 */
	async function markSwitchedOff(id, on = true) {
		const list = data.switchedOff ?? [];
		if (!on && id.startsWith('source:')) {
			const name = id.slice('source:'.length);
			const next = list.filter(
				(/** @type {string} */ other) => other !== id && other !== `${name}/host`
			);
			if (next.length === list.length) return null;
			return saveNodeMarks('switchedOff', next);
		}
		if (list.includes(id) === on) return null;
		return saveNodeMarks(
			'switchedOff',
			on ? [...list, id] : list.filter((/** @type {string} */ other) => other !== id)
		);
	}

	/** Hors du mode édition, le choix s'écrit à la fermeture de la liste. */
	async function saveQuickTabs() {
		if (editing || !quickLayout) return;
		const changed = placement(quickLayout);
		const error = await postEdits({
			layouts:
				current === 0
					? { desktop: { ...changed, name: desks[0].name } }
					: {
							desks: desks.slice(1).map((/** @type {any} */ item, /** @type {number} */ i) => ({
								id: item.id,
								name: item.name,
								...(i + 1 === current ? changed : placement(item.desktop))
							}))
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
	 * @param {boolean} [record] Enregistre l'état précédent dans l'historique Ctrl+Z.
	 */
	async function updateDraft(change, record = true) {
		const beforeLayout = record && editing && draft?.[scope] ? copy(draft[scope]) : null;
		const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
		if (!desk || !appearance.animations || reduced) {
			draft[scope] = change(draft[scope]);
			if (beforeLayout) pushEditHistory(beforeLayout, draft[scope]);
			return;
		}
		/** @type {Map<string, DOMRect>} */
		const before = new Map();
		for (const slot of desk.querySelectorAll('[data-key]')) {
			before.set(/** @type {HTMLElement} */ (slot).dataset.key ?? '', slot.getBoundingClientRect());
		}
		draft[scope] = change(draft[scope]);
		if (beforeLayout) pushEditHistory(beforeLayout, draft[scope]);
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

	/** Le plateau du desk affiché en édition : sa grille et sa place à l'écran. */
	function plateauFrame() {
		const element = /** @type {HTMLElement | null | undefined} */ (desk?.querySelector('.plateau'));
		const layout = draft?.[scope];
		if (!element || !layout?.plateau) return null;
		return {
			rect: element.getBoundingClientRect(),
			grid: { cols: layout.plateau.cols, rows: layout.plateau.rows }
		};
	}

	/**
	 * Tire un bord ou un coin de carte : la carte prend les cases libres, puis pousse et rétrécit ses voisines.
	 * @param {PointerEvent} event
	 * @param {number} index
	 * @param {('left' | 'right' | 'top' | 'bottom')[]} edges Un bord, ou les deux d'un coin.
	 */
	function dragPlateauEdges(event, index, edges) {
		const frame = plateauFrame();
		if (!frame) return;
		event.preventDefault();
		event.stopPropagation();
		const snapshot = copy(draft[scope]);
		const original = editCards(snapshot.widgets);
		const title = titleOf(original[index].type);
		const start = cellAt(event, frame);
		let lastCell = `${start.x},${start.y}`;
		let lastGeom = original.map((c) => `${c.x},${c.y},${c.w},${c.h}`).join(';');
		holdGesture();
		endGesture = followPointer({
			move: (moved) => {
				const cell = cellAt(moved, frame);
				const cellKey = `${cell.x},${cell.y}`;
				if (cellKey === lastCell) return;
				lastCell = cellKey;
				const moves = edgeMoves(original[index], edges, start, cell);
				const result = plateauMoveEdges(original, index, moves, frame.grid);
				const geom = result.cards.map((c) => `${c.x},${c.y},${c.w},${c.h}`).join(';');
				if (geom !== lastGeom) {
					lastGeom = geom;
					draft[scope] = { ...draft[scope], widgets: widgetsOf(result.cards) };
				}
				editMessage = resizeMessage(title, result, index, frame.grid);
			},
			end: () => {
				pushEditHistory(snapshot, draft[scope]);
				releaseGesture();
			}
		});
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
		const original = editCards(snapshot.widgets);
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

		/**
		 * Montre où la carte se poserait en (x, y). Une place impossible ne défait pas l'aperçu
		 * précédent : les cartes ne reviennent pas en arrière pour rien.
		 * @param {number} x
		 * @param {number} y
		 */
		const preview = (x, y) => {
			if (`${x},${y}` === shownCell) return;
			const outcome = placeCard(original, index, x, y, frame.grid);
			if (outcome.kind !== 'blocked' && outcome.kind !== 'none') {
				shownCell = `${x},${y}`;
				updateDraft(() => ({ ...snapshot, widgets: widgetsOf(outcome.cards) }), false);
			}
			editMessage = dropMessage(title, outcome, x, y, (i) => titleOf(original[i].type));
		};

		endGesture = followPointer({
			escape: true,
			move: (moved) => {
				if (!ghost) {
					if (Math.hypot(moved.clientX - from.x, moved.clientY - from.y) < 5) return;
					lift();
				}
				/** @type {HTMLElement} */ (ghost).style.transform =
					`translate(${moved.clientX - grab.x}px, ${moved.clientY - grab.y}px) scale(${scale})`;
				const now = cellAt(moved, frame);
				const x = Math.round(now.x - offset.x);
				const y = Math.round(now.y - offset.y);
				// Le plateau ne se réorganise qu'une fois le pointeur posé un instant sur une case : en plein
				// mouvement, les autres cartes ne sautent pas d'une solution à l'autre.
				const cell = `${x},${y}`;
				if (cell === lastCell) return;
				lastCell = cell;
				clearTimeout(settle);
				settle = setTimeout(() => preview(x, y), PREVIEW_SETTLE_MS);
			},
			end: (kept) => {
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
					editMessage = t('{title} : déplacement annulé.', { title });
				} else {
					pushEditHistory(snapshot, draft[scope]);
				}
				tick().then(() => {
					releaseGesture();
					// Une carte peut saluer sa nouvelle place (l'onduleur fait jaillir un arc).
					if (kept && element) {
						playUi('drop');
						dispatchEvent(new CustomEvent('preemdesk:card-drop', { detail: { element } }));
					}
				});
			}
		});
	}

	/**
	 * Au clavier : déplacer d'une case.
	 * @param {number} index
	 * @param {number} dx
	 * @param {number} dy
	 */
	function nudgePlateau(index, dx, dy) {
		const layout = draft[scope];
		const cards = editCards(layout.widgets);
		const card = cards[index];
		const title = titleOf(card.type);
		const result = plateauMoveCard(cards, index, card.x + dx, card.y + dy, layout.plateau);
		if (result.kind === 'blocked' || result.kind === 'none') {
			editMessage = t('{title} : pas de place de ce côté.', { title });
			return;
		}
		updateDraft((current) => ({ ...current, widgets: widgetsOf(result.cards) }));
		const placed = result.cards[index];
		editMessage =
			result.kind === 'swap' && result.with !== undefined
				? t("{title} s'échange avec {other}.", { title, other: titleOf(cards[result.with].type) })
				: t('{title} : colonne {col}, rangée {row}', {
						title,
						col: placed.x + 1,
						row: placed.y + 1
					});
	}

	/**
	 * Au clavier : tirer un bord d'une case.
	 * @param {number} index
	 * @param {'left' | 'right' | 'top' | 'bottom'} edge
	 * @param {number} delta Positif : la carte grandit.
	 */
	function resizePlateau(index, edge, delta) {
		const layout = draft[scope];
		const result = plateauMoveEdge(editCards(layout.widgets), index, edge, delta, layout.plateau);
		const card = result.cards[index];
		const title = titleOf(card.type);
		if (result.limited) {
			editMessage = `${title} : ${limitReason(card, edge, layout.plateau, delta < 0)}`;
			return;
		}
		draft[scope] = { ...layout, widgets: widgetsOf(result.cards) };
		editMessage = t('{title} : {w} × {h} cases', { title, w: card.w, h: card.h });
	}

	/**
	 * La hauteur, en cases, où le contenu de chaque carte tient : mesurée en édition, elle devient son
	 * minimum. Le réglage « cartes plus petites que leur contenu » rend les minimums fixes par type.
	 * @type {Record<string, number>}
	 */
	let measuredMin = $state({});
	/** Combien de fois chaque carte a grandi d’elle-même pendant cette édition : trois fois au plus. */
	let autoGrown = new Map();

	/**
	 * Les cartes du plateau, avec leur minimum : celui du type, ou celui que leur contenu demande.
	 * @param {any[]} widgets
	 */
	function editCards(widgets) {
		const cards = cardsOf(widgets);
		if (appearance.smallCards) return cards;
		return cards.map((card) =>
			FIT_CONTENT.has(card.type)
				? {
						...card,
						// Jamais au-dessus de sa hauteur actuelle : une carte déjà trop petite ne bloque pas le
						// plateau, elle ne peut seulement plus rétrécir.
						minH: Math.max(card.minH, Math.min(measuredMin[slotKey(card)] ?? 0, card.h))
					}
				: card
		);
	}

	/**
	 * Après chaque modification du plateau : retient la hauteur où chaque carte tient, et fait grandir
	 * celle qui déborde, si la place le permet.
	 */
	function fitContents() {
		const layout = draft?.[scope];
		if (!layout?.plateau || !root) return;
		let cards = editCards(layout.widgets);
		/** @type {Record<string, number>} */
		const records = { ...measuredMin };
		/** @type {{ index: number, missing: number }[]} */
		const short = [];
		cards.forEach((card, index) => {
			if (!FIT_CONTENT.has(card.type)) return;
			const element = /** @type {HTMLElement | null} */ (
				root?.querySelector(`[data-slot="${index}"]`)
			);
			if (!element) return;
			const key = slotKey(card);
			const needed = neededCells(element, card.h);
			records[key] = needed;
			if (needed > card.h) short.push({ index, missing: needed - card.h });
		});
		measuredMin = records;
		cards = editCards(layout.widgets);
		/** @type {string[]} */
		const grown = [];
		/** @type {string[]} */
		const stuck = [];
		for (const { index, missing } of short) {
			const key = slotKey(cards[index]);
			const tries = autoGrown.get(key) ?? 0;
			if (tries >= 3) continue;
			const down = plateauMoveEdge(cards, index, 'bottom', missing, layout.plateau);
			const result = down.limited
				? plateauMoveEdge(cards, index, 'top', missing, layout.plateau)
				: down;
			if (result.limited) stuck.push(titleOf(cards[index].type));
			else {
				// Seules les fois où elle a grandi comptent : une carte bloquée réessaie quand la place se libère.
				autoGrown.set(key, tries + 1);
				cards = result.cards;
				grown.push(titleOf(cards[index].type));
			}
		}
		const lead = buildNote && editMessage.startsWith(buildNote) ? `${buildNote} ` : '';
		if (grown.length) {
			draft[scope] = { ...layout, widgets: widgetsOf(cards) };
			editMessage =
				lead +
				t(
					{
						one: '{names} : agrandie pour que son contenu tienne.',
						other: '{names} : agrandies pour que leur contenu tienne.'
					},
					{ n: grown.length, names: grown.join(', ') }
				);
		} else if (stuck.length) {
			editMessage =
				lead +
				t(
					{
						one: "{names} : son contenu ne tient pas, et la place manque pour l'agrandir.",
						other: '{names} : leur contenu ne tient pas, et la place manque pour les agrandir.'
					},
					{ n: stuck.length, names: stuck.join(', ') }
				);
		}
	}

	// En édition, chaque modification du plateau est suivie d'une mesure, une fois la page redessinée.
	// Pendant un geste (drag ou redimensionnement), on attend le relâchement pour éviter tout reflow en direct.
	$effect(() => {
		if (!editing || appearance.smallCards) return;
		void draft?.[scope]?.widgets;
		// Sans suivre `holdTable` : au lâcher, `releaseGesture` mesure déjà.
		if (untrack(() => holdTable)) return;
		let cancelled = false;
		tick().then(() =>
			requestAnimationFrame(() => !cancelled && !holdTable && untrack(fitContents))
		);
		return () => (cancelled = true);
	});
	$effect(() => {
		if (!editing) autoGrown = new Map();
	});

	/** @param {number} index */
	function removeFromPlateau(index) {
		const title = titleOf(draft[scope].widgets[index]?.type);
		updateDraft((layout) => ({
			...layout,
			widgets: layout.widgets.filter((/** @type {any} */ _, /** @type {number} */ i) => i !== index)
		}));
		editMessage = t(
			'{title} retirée : sa place est libre. La bibliothèque la propose de nouveau.',
			{
				title
			}
		);
		playUi('close');
	}

	/**
	 * Verrouille une carte, ou la libère : verrouillée, elle ne bouge plus, et ses voisines ne la poussent pas.
	 * @param {number} index
	 */
	function toggleLock(index) {
		const layout = draft[scope];
		const before = copy(layout);
		const locked = !layout.widgets[index]?.locked;
		const next = {
			...layout,
			widgets: layout.widgets.map((/** @type {any} */ w, /** @type {number} */ i) =>
				i === index ? { ...w, locked: locked || undefined } : w
			)
		};
		draft[scope] = next;
		pushEditHistory(before, next);
		const title = titleOf(layout.widgets[index]?.type);
		editMessage = locked
			? t('{title} verrouillée : ni déplacée, ni redimensionnée, ni poussée.', { title })
			: t('{title} libérée.', { title });
		playUi('lock');
	}

	/** @param {string} type */
	const titleOf = (type) => WIDGETS[type]?.meta.title ?? type;

	/** ENVOYER À L'IA, dans la roue crantée d'une carte : une conversation sur ce qu'elle montre. @param {any} slot */
	function askAboutCard(slot) {
		const sources = String(slot.dataKey).split('@')[1];
		askAssistant(
			t('Que montre la carte {name} ? Résume son état et ce qui mérite attention.', {
				name: sources ? `${titleOf(slot.type)} (${sources})` : titleOf(slot.type)
			})
		);
	}

	/** Une carte que ce Preemdesk peut poser : ses sources sont là (`available`), ou elle n'en lit aucune. @param {string} type */
	const cardUsable = (type) =>
		type === 'tabs' || !data.edit.available.length || data.edit.available.includes(type);

	/** Le choix des cartes d'un desk construit d'après les API (`deskCards`), d'une rubrique ou de toutes. */
	const buildOptions = $derived({
		categoryOf: (/** @type {string} */ type) => WIDGETS[type]?.meta.category,
		usable: (/** @type {string} */ type) =>
			type in WIDGETS && type !== 'ticker' && cardUsable(type),
		services: data.edit.services.length > 0
	});
	/** Les orientations proposées sur un desk vide : TOUT, puis chaque rubrique qui a des cartes à poser. */
	const builds = $derived.by(() => {
		if (!data.edit.enabled) return [];
		const cards = deskCards(data.edit.sources ?? [], buildOptions);
		if (!cards.length) return [];
		const kinds = CARD_CATEGORIES.filter(({ id }) =>
			cards.some((card) => buildOptions.categoryOf(card.type) === id)
		);
		return [{ id: '', label: t('TOUT') }, ...(kinds.length > 1 ? kinds : [])];
	});
	/** Le message d'un desk construit : l'avertissement de `fitContents` qui suit s'y ajoute au lieu de l'effacer. */
	let buildNote = '';
	/**
	 * Remplit le desk vide en cours d'après les API, en brouillon : ENREGISTRER le garde, ANNULER l'oublie.
	 * @param {string} category Une rubrique, ou `''` pour toutes.
	 */
	function buildHere(category) {
		if (!editing) startEditing();
		const layout = draft?.[scope];
		if (!layout?.plateau || layout.widgets.length) return;
		const { widgets, left } = buildDesk(
			deskCards(data.edit.sources ?? [], { ...buildOptions, category: category || undefined }),
			layout.plateau
		);
		if (!widgets.length) {
			editMessage = t(
				'Aucune carte ne tient sur cet écran : le desk reste vide, la bibliothèque les garde.'
			);
			return;
		}
		updateDraft(() => ({ ...layout, widgets }));
		for (const widget of widgets) {
			const key = mobileKey(widget);
			if (!draft.mobile.includes(key)) draft.mobile = [...draft.mobile, key];
			poll(key);
		}
		editMessage = buildNote = left
			? t(
					{
						one: 'Desk construit d’après tes API. {n} carte n’a pas trouvé de place : la bibliothèque la garde.',
						other:
							'Desk construit d’après tes API. {n} cartes n’ont pas trouvé de place : la bibliothèque les garde.'
					},
					{ n: left }
				)
			: t('Desk construit d’après tes API. Ajuste-le, puis ENREGISTRER ; ANNULER le vide.');
		playUi('drop');
	}

	const library = $derived.by(() => {
		if (!draft) return [];
		const placed = draft[scope].widgets;
		const usable = cardUsable;
		const instances = data.edit.sources ?? [];
		// Les desks à cartes où chaque carte est déjà posée, en onglet aussi (les vues en étiquettes comme PULSE
		// agrègent virtuellement toutes les sources et ne sont pas des desks où l'on pose des cartes).
		const deskCards = parked
			.map((/** @type {any} */ item, /** @type {number} */ i) => ({
				name: item.name,
				labels: item.labels,
				widgets: i === current ? placed : item.desktop.widgets
			}))
			.filter((item) => !item.labels);
		/** @param {string} type @param {string} [source] */
		const placedIn = (type, source) =>
			deskCards
				.filter(({ widgets }) =>
					widgets.some((/** @type {any} */ w) =>
						w.type === type
							? !source ||
								(w.sources?.length
									? w.sources.includes(source)
									: cardSource(w, instances) === source)
							: w.type === 'tabs' && (w.tabs?.length ? w.tabs : DEFAULT_TABS).includes(type)
					)
				)
				.map(({ name }) => name);
		const entries = [];
		/**
		 * @param {string} type
		 * @param {string[]} sources La source d'une carte posée en plus d'une autre du même type.
		 */
		const add = (type, sources) => {
			const next = addToPlateau(draft[scope], type, defaultTabs(placed, usable), sources);
			const name = sources.length ? `${titleOf(type)} (${sources[0]})` : titleOf(type);
			if (!next) {
				editMessage = t(
					"{name} : pas de place libre, même à sa taille minimale. Réduis d'abord une carte.",
					{ name }
				);
				return;
			}
			updateDraft(() => next);
			const key = mobileKey({ type, sources });
			if (!draft.mobile.includes(key)) draft.mobile = [...draft.mobile, key];
			if (type !== 'tabs') poll(key);
			editMessage = t('{name} ajoutée à la première place libre.', { name });
			playUi('drop');
		};
		/** Une carte à source unique sur une source précise (un deuxième hyperviseur). @param {string} type @param {string} name @param {boolean} [here] */
		const onSource = (type, name, here = false) =>
			entries.push({
				key: `${type}@${name}`,
				type,
				title: titleOf(type),
				note: WIDGETS[type].meta.description ?? '',
				from: cardFeeds(type, instances, name),
				category: WIDGETS[type].meta.category,
				placed: placedIn(type, name),
				here,
				onadd: () => add(type, [name])
			});
		for (const type of Object.keys(WIDGETS)) {
			if (type === 'ticker' || !usable(type)) continue;
			const shown = placed.some((/** @type {any} */ w) => w.type === type);
			// Onglets et pages : autant qu'on veut, chacune les siens ou la sienne.
			if (!shown || type === 'tabs' || type === 'frame') {
				entries.push({
					key: type,
					type,
					title: titleOf(type),
					note: WIDGETS[type].meta.description ?? '',
					from: cardFeeds(type, instances),
					category: WIDGETS[type].meta.category,
					placed: type === 'tabs' || type === 'frame' ? [] : placedIn(type),
					here: false,
					onadd: () => add(type, [])
				});
				// Pas encore posée, elle lit la première source : les suivantes ont chacune leur ligne.
				if (!shown)
					for (const name of freeSources(type, placed, instances).slice(1)) onSource(type, name);
				continue;
			}
			// Caméras : une carte de plus tant qu'il reste plus de caméras que de cartes. Elle arrive vide,
			// et se remplit par son menu CAMÉRAS, hors du mode édition.
			if (type === 'cameras') {
				const cards = placed.filter(
					(/** @type {any} */ w) => w.type === 'cameras' && !w.sources?.length
				);
				const known = (fresh.cameras ?? data.widgets.cameras)?.data?.cams?.length ?? 0;
				if (cards.length && known > cards.length) {
					entries.push({
						key: 'cameras+',
						type,
						title: titleOf(type),
						note: t('d’autres caméras'),
						category: WIDGETS[type].meta.category,
						placed: placedIn(type),
						here: false,
						onadd: () => add(type, [])
					});
					continue;
				}
			}
			// Déjà sur le desk : une carte multi-sources reste active pour ses sources libres et grisée pour
			// celles déjà posées ; une carte simple reste visible et grisée plutôt que de disparaître.
			const choices = sourceChoices(type, instances).map((choice) => choice.name);
			if (choices.length > 1) {
				const free = new Set(freeSources(type, placed, instances));
				for (const name of choices) onSource(type, name, !free.has(name));
				continue;
			}
			entries.push({
				key: type,
				type,
				title: titleOf(type),
				note: WIDGETS[type].meta.description ?? '',
				from: cardFeeds(type, instances),
				category: WIDGETS[type].meta.category,
				placed: placedIn(type),
				here: true,
				onadd: () => {}
			});
		}
		return entries;
	});

	/** Le desk dont l'ordre mobile s'édite, ou -1. */
	let orderDesk = $state(-1);
	/** Sur téléphone, la pile : le bouton d'édition y règle l'ordre des cartes, pas le plateau. */
	const stacked = $derived(windowWidth <= MOBILE_MAX_WIDTH && !deskViews[current]?.onBoard);

	/** Les cartes d'un desk dans leur ordre sur téléphone. @param {number} index */
	const mobileItems = (index) =>
		[...deskViews[index].stack]
			.sort((a, b) => a.order - b.order)
			.map((slot) => {
				const { type, sources } = parseDataKey(slot.dataKey);
				return {
					key: slot.dataKey,
					title: sources.length ? `${titleOf(type)} (${sources[0]})` : titleOf(type)
				};
			})
			.filter((item, i, all) => all.findIndex((other) => other.key === item.key) === i);

	/** @param {string[] | null} order */
	async function saveMobileOrder(order) {
		const error = await postEdits({ deskMobile: { desk: desks[orderDesk].id, order } });
		if (error) return error;
		await invalidateAll();
		return '';
	}

	/**
	 * Envoie des modifications au serveur, à la révision lue par la page.
	 * @param {Record<string, unknown>} edits
	 */
	const postEdits = (edits) => sendEdits(data.configRevision, edits);

	/**
	 * Le biomoniteur choisi sur un desk en étiquettes pendant cette visite, en attendant que le YAML le garde :
	 * ici et non dans la vue, car sans lui le tracé d'alerte de l'en-tête revient.
	 * @type {Record<string, boolean>}
	 */
	let chosenBio = $state({});
	/** @param {any} view @returns {boolean} */
	const bioOf = (view) => chosenBio[view.id] ?? view.labels.bio ?? true;
	/**
	 * Les socles, les cartes gardées et les onglets retirés d'un desk en étiquettes, écrits aussitôt.
	 * @param {string} desk
	 * @param {{ group?: string, pinned?: string[], hide?: string[], tabs?: string[], home?: string[], bio?: boolean, dock?: boolean }} labels
	 */
	async function saveLabels(desk, labels) {
		const problem = await postEdits({ deskLabels: { desk, ...labels } });
		if (!problem) await invalidateAll();
		return problem;
	}

	/**
	 * Une carte de l'accueil cochée dans la roue crantée d'un desk en étiquettes : elle se pose sur ce desk.
	 * @param {string} desk
	 * @param {string} type
	 */
	async function addLabelCard(desk, type) {
		const problem = await postEdits({ labelCard: { desk, type } });
		if (!problem) await invalidateAll();
		return problem;
	}

	/**
	 * Les ambiances à soi du panneau, écrites aussitôt : elles ne passent pas par l'aperçu des réglages.
	 * @param {{ name: string, values: Record<string, unknown> }[]} ambiances
	 */
	async function saveAmbiances(ambiances) {
		const problem = await postEdits({ ambiances });
		if (!problem) await invalidateAll();
		return problem;
	}

	/** Les rythmes du bilan, le diagnostic automatique, la langue : écrits aussitôt comme les ambiances. @param {any} edits */
	async function writeAtOnce(edits) {
		const problem = await postEdits(edits);
		if (!problem) await invalidateAll();
		return problem;
	}

	/** La carte dont la source s'écrit, et les refus par carte. */
	let sourceBusy = $state('');
	/** @type {Record<string, string>} */
	let sourceErrors = $state({});

	/**
	 * La place d'une carte affichée dans le fichier. Sur un desk en étiquettes, celle qu'elle a sur le desk qui la
	 * porte ; aucun ne la porte (un onglet, une carte ajoutée d'office) : la même écriture en donne une à ce
	 * desk (`labelCard`), à la suite des siennes.
	 * @param {any} slot
	 */
	function placeOf(slot) {
		const at = { desk: currentId, layout: 'desktop', index: slot.index };
		if (deskViews[current]?.labels) {
			// Sur une vue en étiquettes (PULSE), on n'altère jamais la carte d'un autre desk : on crée une
			// copie propre à la vue (en reprenant les options d'origine) si elle n'en a pas encore.
			if (slot.home?.desk === currentId) return { at: { ...at, ...slot.home } };
			const { sources } = parseDataKey(slot.dataKey);
			return {
				at: { ...at, index: desks[current].own },
				labelCard: {
					desk: currentId,
					type: slot.type,
					sources,
					...(slot.home ? { from: { desk: slot.home.desk, index: slot.home.index } } : {})
				}
			};
		}
		if (slot.home) return { at: { ...at, ...slot.home } };
		return { at: { ...at, screen: deskViews[current]?.variant || undefined } };
	}

	/**
	 * La source que lit une carte à source unique, sans attendre ses données : son titre la garde hors ligne.
	 * @param {any} slot
	 * @returns {string | null}
	 */
	function sourceNameOf(slot) {
		if (!CARD_SOURCES[slot.type] || CARD_SOURCES[slot.type].mode === 'many') return null;
		return (
			parseDataKey(slot.key).sources.join(' + ') ||
			cardSource({ type: slot.type }, data.edit.sources ?? [])
		);
	}

	/** Gravité effective d'une carte (source de vérité `alerts.js` / `providers`). @param {import('#lib/widgets/layout.js').Slot} slot */
	function severityOfSlot(slot) {
		const w = widgetProps(slot.dataKey);
		if (w?.severity) return w.severity;
		const { sources } = parseDataKey(slot.dataKey);
		const names = sources.length
			? sources
			: [cardSource({ type: slot.type }, data.edit.sources ?? [])].filter(Boolean);
		if (!names.length) return null;
		const byId = new Map((data.edit.providers ?? []).map((p) => [p.id, p.severity]));
		const rank = { info: 0, warning: 1, critical: 2 };
		/** @type {import('#lib/sources/common.js').Severity | null} */
		let worst = null;
		for (const name of names) {
			if (!name) continue;
			const sev = byId.get(name);
			if (!sev) continue;
			if (!worst || rank[sev] > rank[worst]) worst = sev;
		}
		return worst;
	}

	/**
	 * Le menu de source d'une carte du desk affiché : seulement hors du mode édition, dont le brouillon
	 * s'écrit d'un bloc, et quand la carte a vraiment le choix.
	 * @param {any} slot
	 * @returns {import('#lib/ui/panel-context.js').SourcePicker | null}
	 */
	function pickerFor(slot) {
		if (!data.edit.enabled || editing || quickLayout) return null;
		// Sur un desk en étiquettes, une carte qu'aucun desk ne porte : sa source est ce qui la distingue.
		if (deskViews[current]?.labels && !slot.home) return null;
		const gallery = slot.type === 'gallery';
		const instances = (gallery ? data.edit.galleries : data.edit.sources) ?? [];
		// Une source déjà affichée par une autre carte du desk se montre sans se choisir : jamais deux fois la même.
		// Dans une vue en étiquettes, une galerie ne compte que celles de la vue : la carte du desk d'origine y reste
		// cachée derrière sa copie, et l'écarter empêcherait d'y revenir.
		const cards =
			gallery && deskViews[current]?.labels
				? liveLayout.widgets.map((/** @type {any} */ widget) =>
						widget.home?.desk === currentId ? widget : { type: '' }
					)
				: liveLayout.widgets;
		const free = new Set(freeSources(slot.type, cards, instances, slot.index));
		// Celles de la carte restent les siennes, même si une autre les lit aussi (fichier écrit à la main).
		const named = parseDataKey(slot.key).sources;
		const selected = named.length ? named : [cardSource({ type: slot.type }, instances) ?? ''];
		const all = gallery
			? data.edit.galleries.map((choice) => ({ ...choice, label: galleryLabel(choice) }))
			: sourceChoices(slot.type, instances);
		if (all.length < 2) return null;
		const choices = all.map((choice) => ({
			...choice,
			taken: !free.has(choice.name) && !selected.includes(choice.name)
		}));
		const busy = sourceBusy === slot.key;
		const error = sourceErrors[slot.key] ?? '';
		if (CARD_SOURCES[slot.type]?.mode === 'merge') {
			// Plusieurs sources cochées : la carte les réunit, dans l'ordre du fichier.
			return {
				choices,
				selected,
				busy,
				error,
				choose: (names) => chooseSource(slot, names)
			};
		}
		return { choices, busy, error, choose: (names) => chooseSource(slot, names) };
	}

	/**
	 * Écrit les sources choisies dans le YAML, pour cette carte seule.
	 * @param {any} slot
	 * @param {string[]} names
	 */
	async function chooseSource(slot, names) {
		sourceBusy = slot.key;
		sourceErrors = { ...sourceErrors, [slot.key]: '' };
		const placed = placeOf(slot);
		const error = await postEdits({
			...(placed.labelCard ? { labelCard: placed.labelCard } : {}),
			cardSources: { ...placed.at, type: slot.type, sources: names }
		});
		sourceBusy = '';
		if (error) {
			sourceErrors = { ...sourceErrors, [slot.key]: error };
			return;
		}
		await invalidateAll();
	}

	/** Options Services appliquées immédiatement à l'écran pendant l'écriture YAML. @type {Record<string, Record<string, unknown>>} */
	let optimisticServices = $state({});
	/** File sérialisée par carte Services pour absorber les clics rapides sans 409. @type {Map<string, { deskId: string, slotKey: string, slot: any, patch: Record<string, unknown>, busy: boolean }>} */
	const serviceWriteQueue = new Map();

	/** @param {any} slot */
	const servicesOptionsOf = (slot) => {
		const over = optimisticServices[`${currentId}:${slot.key}`];
		return over ? { ...slot.options, ...over } : slot.options;
	};

	/**
	 * Applique tout de suite un choix d'affichage Services (taille, tri, socles, conteneurs compacts)
	 * puis écrit le YAML en file sérialisée pour ne pas bloquer l'interface ni provoquer de 409.
	 * @param {any} slot
	 * @param {Record<string, unknown>} patch
	 */
	async function changeServicesOptions(slot, patch) {
		const deskId = currentId;
		const id = `${deskId}:${slot.key}`;
		optimisticServices = {
			...optimisticServices,
			[id]: { ...(optimisticServices[id] ?? {}), ...patch }
		};
		const entry = serviceWriteQueue.get(id) ?? {
			deskId,
			slotKey: slot.key,
			slot,
			patch: {},
			busy: false
		};
		entry.slot = slot;
		entry.patch = { ...entry.patch, ...patch };
		serviceWriteQueue.set(id, entry);
		if (entry.busy) return '';
		entry.busy = true;
		let lastError = '';
		try {
			while (Object.keys(entry.patch).length) {
				const nextPatch = entry.patch;
				entry.patch = {};
				const freshSlot =
					deskViews
						.find((view) => view.id === entry.deskId)
						?.stack.find((item) => item.key === entry.slotKey) ?? entry.slot;
				lastError = await writeCard(freshSlot, { cardServices: { options: nextPatch } });
				if (lastError) break;
				if ('usage' in nextPatch && nextPatch.usage) poll('services');
			}
		} finally {
			entry.busy = false;
			serviceWriteQueue.delete(id);
			const { [id]: _done, ...rest } = optimisticServices;
			optimisticServices = rest;
		}
		return lastError;
	}

	/**
	 * Écrit un choix fait depuis une carte du desk affiché (ses caméras, ses machines, ses vues), pour
	 * cette carte seule, en une écriture même s'il en touche plusieurs. Rend le refus du serveur, ou une
	 * chaîne vide.
	 * @param {any} slot
	 * @param {Partial<Record<'cardCams' | 'cardEvery' | 'cardRange' | 'cardRefresh' | 'cardMachines' | 'cardInterfaces' | 'cardViews' | 'cardSwitch' | 'cardStorage' | 'cardGit' | 'cardServices' | 'cardHide' | 'cardEntities' | 'cardAlerts' | 'cardApi' | 'cardFrame', Record<string, unknown>>>} edits
	 */
	async function writeCard(slot, edits) {
		const { at, labelCard } = placeOf(slot);
		const error = await postEdits({
			...(labelCard ? { labelCard } : {}),
			...Object.fromEntries(
				Object.entries(edits).map(([edit, values]) => [edit, { ...at, ...values }])
			)
		});
		if (error) return error;
		await invalidateAll();
		return '';
	}

	/**
	 * Les desks renommés, réordonnés ou supprimés depuis le + de leur barre. Le desk affiché reste
	 * affiché, à sa nouvelle place ; supprimé, la page revient au premier.
	 * @param {{ id: string, name: string }[]} list
	 */
	async function manageDesks(list) {
		const shownId = currentId;
		const error = await postEdits({ deskList: list });
		if (error) return error;
		await invalidateAll();
		const index = Math.max(
			0,
			desks.findIndex((/** @type {any} */ item) => item.id === shownId)
		);
		wantedDesk = index;
		visited = [...new Set([...visited, index])];
		syncDeskUrl(index);
		return '';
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
						locked: w.locked || undefined,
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
				mobile: draft.mobile,
				header: draft.header && Object.keys(draft.header).length ? draft.header : null,
				desks: others.map((item) => ({
					id: item.id,
					name: item.name,
					...deskPlacement(item)
				}))
			},
			severities
		});
		saving = false;
		if (error) {
			editMessage = error;
			return;
		}
		const keptId = parked[current]?.id;
		await invalidateAll();
		playUi('confirm');
		stopEditing(true, keptId);
	}

	function stopArranging() {
		arrangingServices = false;
		arrangingServicesSlot = null;
		serviceOrderDraft = null;
		arrangeMessage = '';
	}

	/**
	 * Écrit l'ordre choisi, et le classement `custom` sur la carte Services en cours.
	 */
	async function saveServiceOrder() {
		savingServiceOrder = true;
		arrangeMessage = '';
		const placed = arrangingServicesSlot ? placeOf(arrangingServicesSlot) : null;
		const error = await postEdits({
			...(placed?.labelCard ? { labelCard: placed.labelCard } : {}),
			...(placed
				? { cardServices: { ...placed.at, options: { sort: 'custom' } } }
				: { appearance: { serviceSort: 'custom' } }),
			...(serviceOrderDraft ? { serviceOrder: serviceOrderDraft } : {})
		});
		if (error) arrangeMessage = error;
		else {
			// L'aperçu quitte l'adresse, le reste y reste.
			const params = new URLSearchParams(location.search);
			params.delete('serviceSort');
			await goto(`?${params}`, { replace: true, refreshAll: true, reset: false });
			stopArranging();
		}
		savingServiceOrder = false;
	}

	/**
	 * Hauteur en cases d'une rangée : celle de sa plus haute carte réglée, 0 s'il n'y en a pas.
	 * @param {{ height?: number | null }[]} slots
	 */
	const tallest = (slots) => Math.max(0, ...slots.map((slot) => slot.height ?? 0));

	/**
	 * Réglages en aperçu : ceux du panneau, en mémoire. Sans droit d'écrire, ceux de l'adresse, différents du
	 * YAML ; un paramètre d'écran (`?cameras=0`, un thème par écran) n'est pas un aperçu pour qui peut écrire.
	 */
	const pendingSettings = $derived(
		data.edit.enabled
			? preview.values
			: Object.fromEntries(
					Object.entries(data.appearanceDefaults)
						.filter(([key, value]) => /** @type {any} */ (settings)[key] !== value)
						.map(([key]) => [key, /** @type {any} */ (settings)[key]])
				)
	);

	/** ANNULER : l'aperçu s'oublie, le YAML reprend la main ; les paramètres d'écran de l'adresse restent. */
	async function discardSettings() {
		settingsMessage = '';
		if (data.edit.enabled) preview.values = {};
		else await goto(current > 0 ? `?desk=${currentId}` : '?', { replace: true });
	}

	/** @returns {Promise<boolean>} Vrai si les réglages sont écrits. */
	async function saveSettings() {
		settingsMessage = '';
		const error = await postEdits({ appearance: pendingSettings });
		if (error) {
			settingsMessage = error;
			return false;
		}
		// Le YAML porte désormais l'aperçu : relu d'abord, pour qu'aucun réglage ne clignote.
		await invalidateAll();
		preview.values = {};
		return true;
	}

	const alertDeskLoc = $derived(
		locateIncidentDesks(incidents, desks, current, {
			services: (fresh.services ?? data.widgets.services)?.data?.services ?? [],
			instances: data.edit.sources ?? [],
			widgetSources: widgetSourceKinds
		})
	);
	const alertBanner = $derived(
		formatPulseBanner(incidents, now, {
			phase: alertPhase,
			lastSubject: alertLastSubject,
			singleOtherDesk: alertDeskLoc.singleOtherDesk
		})
	);
	/** Le biomoniteur d'une vue en étiquettes a son propre tracé. */
	const alertPulseless = $derived(!!deskViews[current]?.labels && bioOf(deskViews[current]));
	/** Les vues en étiquettes dont le tiroir des incidents est ouvert. @type {Record<string, boolean>} */
	let incidentsShown = $state({});
	// Pas de bouton quand l'alerte est déjà à l'écran.
	const alertTabless = $derived(
		editing ||
			!!data.kiosk ||
			(!!deskViews[current]?.labels && incidentsShown[deskViews[current].id])
	);

	const rootStyle = $derived(
		`${themeVars(appearance)};${cardVars(appearance)};${paceVars(appearance)};--glow:${appearance.glowLevel / 100};--gap:${GAP_REM}rem`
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
	{#if appearance.dotSize !== 'md'}
		{@html `<style>:root{--dot-size:${appearance.dotSize === 'sm' ? 'max(0.5rem, 8px)' : 'max(0.75rem, 12px)'}}</style>`}
	{/if}
</svelte:head>

{#snippet frozenBadge(/** @type {string} */ type)}
	{@const since = frozenFor(type)}
	{#if since}
		<span class="frozen-badge font-mono">NO SIGNAL · {t('il y a {age}', { age: since })}</span>
	{/if}
{/snippet}
{#snippet slotCard(
	/** @type {any} */ slot,
	/** @type {boolean} */ fill,
	/** @type {boolean} */ active,
	/** @type {boolean} */ onBoard = false
)}
	{@const { Component, meta } = WIDGETS[slot.type]}
	<!-- Une modification du plateau recrée chaque `slot` : lue à part, la clé ne change pas, et les données de la carte non plus. -->
	{@const dataKey = slot.dataKey}
	{#snippet servicesControls()}
		<ServicesControls
			{appearance}
			options={servicesOptionsOf(slot)}
			onchange={data.edit.enabled && !editing && !data.emptyInstance
				? (/** @type {any} */ patch) => changeServicesOptions(slot, patch)
				: undefined}
			arranging={arrangingServices}
			saving={savingServiceOrder}
			onarrange={data.edit.enabled && !editing
				? () => {
						arrangingServicesSlot = slot;
						arrangingServices = true;
					}
				: undefined}
			onvalidate={saveServiceOrder}
			oncancel={stopArranging}
			onrecheck={data.zone === 'lan' ? recheckServices : undefined}
		/>
	{/snippet}
	<div
		class="slot"
		class:frozen={frozenFor(slot.dataKey)}
		class:fill
		class:placeholder={slot.key === draggingKey}
		class:touched={active && slot.key === touchedKey}
		onclickcapture={(event) => touchCard(event, slot.key)}
		class:sized={slot.height}
		style="--order:{slot.order};--grow:{slot.grow};--h:{slot.height ?? 0}"
		data-slot={slot.index}
		data-key={slot.key}
	>
		{@render frozenBadge(slot.dataKey)}
		<!-- Une carte qui plante reste seule à tomber : sans barrière, SvelteKit remplaçait toute la page par « 500 ». -->
		<svelte:boundary onerror={(error) => reportError(error)}>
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
				<CardSource
					picker={active ? pickerFor(slot) : null}
					link={editing ? null : data.links[slot.dataKey]}
					name={sourceNameOf(slot)}
					severity={severityOfSlot(slot)}
					rhythm={rhythmFor(slot, active)}
					talk={assistantPanel.available && !editing && TALKABLE_CARDS.includes(slot.type)
						? () => askAboutCard(slot)
						: null}
				>
					<Component
						{...widgetProps(dataKey)}
						options={slot.type === 'services' ? servicesOptionsOf(slot) : slot.options}
						searching={!!query.trim()}
						tabs={slot.type === 'services' ? servicesControls : undefined}
						oncams={slot.type === 'cameras' && data.edit.enabled && !editing
							? (/** @type {string[]} */ cams) => writeCard(slot, { cardCams: { cams } })
							: undefined}
						onevery={slot.type === 'cameras' && data.edit.enabled && !editing
							? (/** @type {number | null} */ every) => writeCard(slot, { cardEvery: { every } })
							: undefined}
						onrange={(slot.type === 'ups' || slot.type === 'energy') &&
						data.edit.enabled &&
						!editing
							? (/** @type {number | null} */ range) =>
									writeCard(slot, {
										cardRange: { type: slot.type, range }
									})
							: undefined}
						onenergy={slot.type === 'energy' && data.edit.enabled && !editing
							? async (/** @type {Record<string, unknown>} */ energy) => {
									const err = await postEdits({ energy });
									if (!err) {
										await invalidateAll();
										await poll('energy');
									}
									return err ?? '';
								}
							: undefined}
						onmachines={slot.type === 'traffic' && data.edit.enabled && !editing
							? (/** @type {string[]} */ machines) =>
									writeCard(slot, { cardMachines: { machines } })
							: undefined}
						oninterfaces={slot.type === 'speed' && data.edit.enabled && !editing
							? (/** @type {string[]} */ interfaces) =>
									writeCard(slot, { cardInterfaces: { interfaces } })
							: undefined}
						onentities={slot.type === 'home' && data.edit.enabled && !editing
							? (/** @type {string[]} */ entities, /** @type {Record<string, any>} */ alerts) =>
									writeCard(slot, { cardEntities: { entities }, cardAlerts: { alerts } })
							: undefined}
						onmute={slot.type === 'alerts' && data.edit.enabled && !editing ? muteAlert : undefined}
						onoff={(slot.type === 'alerts' || slot.type === 'services' || slot.type === 'node') &&
						data.edit.enabled &&
						!editing
							? markSwitchedOff
							: undefined}
						onviews={slot.type === 'node' && data.edit.enabled && !editing
							? (/** @type {Record<string, string | boolean | string[]>} */ views) =>
									writeCard(slot, { cardViews: { views } })
							: undefined}
						onswitch={slot.type === 'switch' && data.edit.enabled && !editing
							? (/** @type {{ compact: boolean }} */ choice) =>
									writeCard(slot, { cardSwitch: choice })
							: undefined}
						onstorage={slot.type === 'storage' && data.edit.enabled && !editing
							? (/** @type {{ view: string }} */ choice) => writeCard(slot, { cardStorage: choice })
							: undefined}
						ongit={slot.type === 'git' && data.edit.enabled && !editing
							? (/** @type {{ view: string }} */ choice) => writeCard(slot, { cardGit: choice })
							: undefined}
						onwatch={slot.type === 'switch' && data.edit.enabled && !editing && sourceNameOf(slot)
							? (/** @type {string[]} */ watch) =>
									postEdits({
										switchWatch: { source: /** @type {string} */ (sourceNameOf(slot)), watch }
									})
							: undefined}
						onframe={slot.type === 'frame' && data.edit.enabled && !editing
							? (/** @type {Record<string, unknown>} */ choice) =>
									writeCard(slot, { cardFrame: choice })
							: undefined}
						onfields={slot.type === 'api' && data.edit.enabled && !editing
							? (/** @type {Record<string, unknown>} */ choice) =>
									writeCard(slot, { cardApi: choice })
							: undefined}
						onhide={CARD_FIELDS[slot.type] && data.edit.enabled && !editing
							? (/** @type {string[]} */ hide) =>
									writeCard(slot, { cardHide: { type: slot.type, hide } })
							: undefined}
					/>
				</CardSource>
			{/if}
			{#snippet failed(_error, reset)}
				<Panel tag={meta.title.toUpperCase()}>
					<p class="m-0 font-mono text-data">
						{t('Cette carte a planté ; le reste de la page continue.')}
						<span class="text-label">{t('Détail dans la console et au journal du conteneur.')}</span
						>
					</p>
					<button type="button" class="cw-card-action mt-2" onclick={reset}>{t('RÉESSAYER')}</button
					>
				</Panel>
			{/snippet}
		</svelte:boundary>
		{#if editing && active && onBoard}
			<PlateauEditor
				title={meta.title}
				index={slot.index}
				w={slot.w}
				h={slot.h}
				ondrag={(event) => dragPlateauCard(event, slot.index)}
				onedge={(event, edges) => dragPlateauEdges(event, slot.index, edges)}
				onmove={(dx, dy) => nudgePlateau(slot.index, dx, dy)}
				onresize={(edge, delta) => resizePlateau(slot.index, edge, delta)}
				onremove={() => removeFromPlateau(slot.index)}
				locked={!!draft?.[scope]?.widgets[slot.index]?.locked}
				onlock={() => toggleLock(slot.index)}
				ontabs={slot.type === 'tabs'
					? (event) => openTabChooser(slot.key, event.currentTarget)
					: undefined}
			/>
		{/if}
	</div>
{/snippet}

{#snippet labelCard(/** @type {any} */ slot)}
	{@render slotCard(slot, false, true)}
{/snippet}

<svelte:window
	onkeydown={onDeskKey}
	onclick={(event) => {
		leaveTouchedCard(event);
		openInFrame(event);
	}}
	bind:innerWidth={windowWidth}
/>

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
	class:head-low={headerLow}
	data-card-title={appearance.cardTitle === 'classic' ? undefined : appearance.cardTitle}
	data-card-frame={appearance.cardFrame === 'simple' ? undefined : appearance.cardFrame}
	style="{rootStyle};--bar-h:{barHeight}px;--zoom-ms:{zoomMs}ms"
>
	<div class="sheet" bind:this={sheet} style={sheetStyle}>
		<Background
			theme={appearance.theme}
			accent={appearance.accent}
			second={appearance.second}
			background={appearance.background}
			wallpaper={appearance.wallpaper}
			scanlines={appearance.scanlines}
		/>

		<a class="skip font-mono" href="#desk">{t('Aller au tableau de bord')}</a>

		{#if data.assistant}<AssistantPanel />{/if}

		<div class="shell" class:kiosk={data.kiosk} bind:this={shell}>
			{#if !data.kiosk}
				<Header
					title={data.title}
					brand={data.brand}
					weather={headerWeather ? ((fresh.weather ?? data.widgets.weather)?.data ?? null) : null}
					host={data.widgets.node?.data?.name?.toLowerCase() ?? ''}
					outside={data.zone === 'outside'}
					{version}
					demoLabel={showOnboarding ? '' : demoLabel}
					artifacts={appearance.glitches ? appearance.artifacts : 0}
					logoGlitch={appearance.glitches ? appearance.logoGlitch : 0}
					titleSeconds={appearance.titleSeconds}
					badgeSeconds={appearance.badgeSeconds}
					decodeMs={appearance.decodeMs}
					greeting={appearance.greeting ? appearance.greetingName : null}
					netrunner={appearance.netrunner}
					waiting={!plateauGrid}
					animations={appearance.animations && !calm}
					bind:query
					{searchCount}
					{searchHits}
					onsearch={openFirstMatch}
					onedit={showOnboarding
						? undefined
						: data.edit.enabled
							? stacked
								? () => (orderDesk = current)
								: startEditing
							: undefined}
					editOff={!editing && !!deskViews[current]?.labels}
					editAnywhere={plateauWanted || stacked}
					low={headerLow}
					{editing}
					places={editing ? draft.header : data.layouts.header}
					snapLines={headerSnapLines}
					onplace={editing
						? (block, value) => {
								draft.header = { ...draft.header, [block]: value };
								const name = t(HEADER_BLOCKS[block]);
								editMessage =
									value === null
										? t('{name} : place automatique.', { name })
										: t('{name} : à {pct} % de la largeur.', {
												name,
												pct: Math.round(value * 100)
											});
							}
						: undefined}
				>
					{#snippet nav()}
						{#if !showOnboarding}
							<DeskNav
								{desks}
								current={opening ?? current}
								alertDesks={alertDeskLoc.alertDesks}
								onselect={goToDesk}
								onpress={mountDesk}
								onadd={data.edit.enabled ? addDesk : undefined}
								onmanage={data.edit.enabled && !editing ? manageDesks : undefined}
								onmobile={(index) => (orderDesk = index)}
							/>
						{/if}
					{/snippet}
					{#snippet alertButton()}
						{#if !alertTabless}
							<AlertButton
								phase={alertPhase}
								open={alertOpen}
								count={alertBanner.mobileCount}
								name={alertBanner.mobileName}
								backText={alertBanner.text}
								elapsed={alertBanner.elapsed}
								desk={alertBanner.jumpDesk === null
									? null
									: (alertDeskLoc.singleOtherDesk?.num ?? null)}
								leaving={alertLeaving}
								still={!appearance.animations}
								bind:triggerEl={alertTrigger}
								ontoggle={() => (alertOpen = !alertOpen)}
							/>
						{/if}
					{/snippet}
				</Header>
			{/if}

			{#if !data.kiosk && !showOnboarding && ((data.firstLaunch && !welcomeDismissed) || (data.emptyInstance && data.demoMode))}
				<div class="welcome-banner cw-chamfer-sm" role="region" aria-label={t('DÉMARRAGE')}>
					<span class="welcome-tag font-mono">{t('DÉMARRAGE')}</span>
					<span class="welcome-text"
						>{t(
							'Premier lancement — définis le mot de passe admin et connecte tes premières sources.'
						)}</span
					>
					<a class="welcome-cta font-mono" href="/settings">{t('CONFIGURER →')}</a>
					{#if data.emptyInstance && data.demoMode}
						<button
							type="button"
							class="welcome-exit font-mono"
							onclick={() => {
								playUi('close');
								goto('/');
							}}>{t('QUITTER LA DÉMO')}</button
						>
					{:else}
						<button
							type="button"
							class="welcome-close font-mono"
							onclick={dismissWelcome}
							aria-label={t('Masquer')}>✕</button
						>
					{/if}
				</div>
			{/if}

			{#if data.configErrors.length && !configErrorsHidden}
				<div class="config-errors font-mono text-data" role="alert">
					<button
						type="button"
						class="cw-card-action hide-errors"
						onclick={() => (configErrorsHidden = true)}>{t('MASQUER')}</button
					>
					<p class="m-0 font-bold">
						{t('Configuration invalide :')}
						{data.configIsExample
							? t("les données d'exemple restent affichées.")
							: t('la dernière version valide reste en service.')}
					</p>
					<ul class="m-0 list-none p-0">
						{#each data.configErrors as { key, line, message } (`${key}-${line}`)}
							<li>
								{line ? t('ligne {line} · ', { line }) : ''}{t('{name} : {message}', {
									name: key,
									message
								})}
							</li>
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
				class:unmeasured={!plateauGrid && !showOnboarding}
				ontouchstart={onSwipeStart}
				ontouchend={onSwipeEnd}
			>
				{#if showOnboarding}
					<OnboardingScreen
						canConfigure={data.zone === 'lan'}
						storageError={data.storageError}
						ondemo={() => {
							playUi('open');
							goto('/?demo=1');
						}}
					/>
				{:else}
					<div class="track" class:sliding bind:this={track}>
						{#each deskViews as view, i (view.id)}
							<div
								bind:this={deskElements[i]}
								class="desk"
								class:editing
								class:leaving={sliding?.from === i}
								class:off={sliding ? i !== sliding.from && i !== sliding.to : i !== current}
								class:sleeping={i !== current && i !== awakeLeaving}
								inert={i !== current}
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
										{#if !view.plateau?.cards?.length}
											<div class="empty-desk">
												<span class="empty-tag font-mono">{t('DESK//VIDE')}</span>
												<p class="empty-title">{t('Ce desk n’a encore aucune carte.')}</p>
												{#if editing}
													<p class="empty-desc">
														{t(
															'Ouvre la bibliothèque dans la barre du haut pour poser ta première carte.'
														)}
													</p>
													<button
														type="button"
														class="empty-cta font-mono"
														onclick={() => (libraryOpen = true)}
													>
														{t('OUVRIR LA BIBLIOTHÈQUE')} →
													</button>
												{:else}
													<p class="empty-desc">
														{t(
															'Active le mode édition pour ouvrir la bibliothèque et disposer tes cartes librement.'
														)}
													</p>
													{#if data.edit.enabled}
														<button
															type="button"
															class="empty-cta font-mono"
															onclick={startEditing}
														>
															{t('ACTIVER LE MODE ÉDITION')} →
														</button>
													{/if}
												{/if}
												{#if i === current && builds.length}
													<div class="build" role="group" aria-labelledby="build-label-{i}">
														<span class="build-label font-mono" id="build-label-{i}"
															>{t('OU CONSTRUIS-LE D’APRÈS TES API')}</span
														>
														<div class="cw-chain">
															{#each builds as choice (choice.id)}
																<button
																	type="button"
																	class="cw-chain-item"
																	onclick={() => buildHere(choice.id)}>{choice.label}</button
																>
															{/each}
														</div>
													</div>
												{/if}
											</div>
										{/if}
										{#if editing && i === current && shownGrid}
											<PlateauRulers cols={shownGrid.cols} rows={shownGrid.rows} />
										{/if}
									</div>
								{:else if visited.includes(i) && view.labels}
									<!-- Vue en étiquettes : le dock à gauche, la scène à droite, à la place du plateau. -->
									<div class="labels-host">
										<LabelsView
											slots={view.stack}
											group={view.labels.group}
											pinned={view.labels.pinned}
											hide={view.labels.hide}
											tabKeys={view.labels.tabs}
											homeKeys={view.labels.home}
											available={data.edit.available}
											bind:vital={() => bioOf(view), (on) => (chosenBio[view.id] = on)}
											bind:incidentsShown={
												() => incidentsShown[view.id] ?? false,
												(shown) => (incidentsShown[view.id] = shown)
											}
											showDock={view.labels.dock}
											propsOf={widgetProps}
											card={labelCard}
											animated={appearance.animations && !appearance.lightMode}
											active={i === current}
											onsave={data.edit.enabled
												? (labels) => saveLabels(view.id, labels)
												: undefined}
											onadd={data.edit.enabled ? (type) => addLabelCard(view.id, type) : undefined}
											onmute={data.edit.enabled && !editing ? muteAlert : undefined}
											onoff={data.edit.enabled && !editing ? markSwitchedOff : undefined}
											off={data.offSources ?? []}
											test={alertTest}
											critical={incidents}
											onsee={seeIncidents}
											{now}
											instances={data.edit.sources ?? []}
											providers={data.edit.providers ?? []}
										/>
									</div>
								{:else if visited.includes(i)}
									<!-- Écran étroit sans disposition à sa taille : les cartes en pile, dans l'ordre mobile. -->
									{#if view.stack.length}
										{#each view.stack as slot (slot.key)}
											{@render slotCard(slot, false, i === current)}
										{/each}
									{:else}
										<div class="empty-desk in-stack">
											<span class="empty-tag font-mono">{t('DESK//VIDE')}</span>
											<p class="empty-title">{t('Ce desk n’a encore aucune carte.')}</p>
											<p class="empty-desc">
												{t(
													'Active le mode édition pour ouvrir la bibliothèque et disposer tes cartes librement.'
												)}
											</p>
											{#if data.edit.enabled && !editing}
												<button type="button" class="empty-cta font-mono" onclick={startEditing}>
													{t('ACTIVER LE MODE ÉDITION')} →
												</button>
											{/if}
										</div>
									{/if}
								{/if}
							</div>
						{/each}
					</div>
				{/if}
			</main>
		</div>

		{#snippet browserDock()}
			{#if frameTabs.length}
				<div
					class="frame-dock cw-chain font-mono"
					role="group"
					aria-label={t('Onglets du navigateur')}
				>
					{#each frameTabs as tab (tab.id)}
						{@const active = frameOpen && activeFrameId === tab.id}
						<div class="dock-pill cw-chain-item" class:active data-dock-tab={tab.id}>
							<button
								type="button"
								class="dock-go"
								title={t('Afficher {name}', { name: tab.name })}
								onclick={() => {
									activeFrameId = tab.id;
									if (!frameOpen) {
										frameOpen = true;
										playUi('open');
									} else {
										playUi('tab');
									}
								}}
							>
								<span class="dock-dot" aria-hidden="true"></span>
								<span>{tab.name}</span>
							</button>
							<button
								type="button"
								class="dock-x"
								title={t('Fermer {name}', { name: tab.name })}
								aria-label={t('Fermer {name}', { name: tab.name })}
								onclick={() => closeFrameTab(tab.id)}>✕</button
							>
						</div>
					{/each}
				</div>
			{/if}
		{/snippet}

		{#if appearance.ticker && !data.kiosk}
			{#if showOnboarding}
				<Ticker
					status="ok"
					data={{
						items: [
							{
								source: 'PREEMDESK',
								title: t('en veille — en attente de ta première source dans /settings'),
								href: null
							}
						],
						phrases: []
					}}
				/>
			{:else if data.widgets.ticker}
				<Ticker {...widgetProps('ticker')} dock={frameTabs.length ? browserDock : undefined} />
			{:else}
				<Ticker
					status="ok"
					data={{ items: [], phrases: [] }}
					dock={frameTabs.length ? browserDock : undefined}
				/>
			{/if}
		{:else if !data.kiosk && frameTabs.length}
			<div class="frame-dock-float">{@render browserDock()}</div>
		{/if}
	</div>

	<AlertTab
		{incidents}
		{now}
		{appearance}
		onsee={seeIncidents}
		ongoto={goToDesk}
		incidentDesks={alertDeskLoc.byIncident}
		{hushed}
		zoomed={table !== null}
		low={headerLow && !data.kiosk}
		dockTop={editing ? barHeight : 0}
		tabless={alertTabless}
		pulseless={alertPulseless}
		kiosk={!!data.kiosk}
		bind:open={alertOpen}
		bind:phase={alertPhase}
		bind:lastSubject={alertLastSubject}
		bind:leaving={alertLeaving}
		trigger={alertTrigger}
	/>

	{#if coachStep}
		<OnboardingCoach
			step={coachStep.step}
			total={coachStep.total}
			selector={coachStep.selector}
			title={coachStep.title}
			body={coachStep.body}
			ondismiss={dismissCoach}
		/>
	{/if}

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
	{#if orderDesk !== -1}
		<MobileOrder
			name={desks[orderDesk].name}
			items={mobileItems(orderDesk)}
			own={Boolean(desks[orderDesk].mobile)}
			onsave={saveMobileOrder}
			onclose={() => (orderDesk = -1)}
		/>
	{/if}
	{#if editing}
		<EditBar
			{library}
			services={data.edit.services.map((/** @type {any} */ item) => ({
				...item,
				severity: severities.services[item.name] ?? item.severity
			}))}
			providers={data.edit.providers.map((/** @type {any} */ item) => ({
				...item,
				severity: severities.providers[item.id] ?? item.severity
			}))}
			{saving}
			message={editMessage}
			onseverity={(kind, id, severity) => (severities[kind][id] = severity)}
			oncancel={stopEditing}
			onsave={saveLayout}
			{desks}
			current={opening ?? current}
			onselectdesk={goToDesk}
			motionMs={zoomMs}
			onadddesk={addDesk}
			onrenamedesk={renameDesk}
			onmovedesk={moveDesk}
			onremovedesk={removeDesk}
			screen={screenBar}
			borrowed={!!deskViews[current]?.labels}
			bind:libraryOpen
			bind:query={libraryQuery}
			history={historyKey
				? {
						canUndo: canUndoHistory(editHistory, historyKey),
						canRedo: canRedoHistory(editHistory, historyKey),
						onundo: undoDraft,
						onredo: redoDraft
					}
				: null}
			header={plateauOn && !data.kiosk
				? {
						side: draft.header?.side ?? 'top',
						onchoose: (/** @type {'top' | 'bottom'} */ side) => {
							draft.header = { ...draft.header, side };
							editMessage =
								side === 'bottom'
									? t('En-tête en bas : le bandeau passe en haut.')
									: t('En-tête en haut.');
						}
					}
				: null}
		/>
	{/if}

	<Kiosk
		options={data.screenOptions}
		paused={editing || frameOpen}
		onnext={() => goToDesk((current + 1) % desks.length)}
	/>

	{#if frameTabs.length}
		<ServiceFrame
			tabs={frameTabs}
			activeId={activeFrameId}
			open={frameOpen}
			refused={data.frameRefused}
			animated={appearance.animations && !calm}
			onselect={(id) => (activeFrameId = id)}
			onnavigate={(id, url) => {
				frameTabs = frameTabs.map((tab) =>
					tab.id === id ? { ...tab, url, name: frameNameOf(url), loaded: false } : tab
				);
			}}
			onrefresh={(id) => {
				frameTabs = frameTabs.map((tab) =>
					tab.id === id ? { ...tab, attempt: tab.attempt + 1, loaded: false } : tab
				);
			}}
			onloaded={(id) => {
				frameTabs = frameTabs.map((tab) => (tab.id === id ? { ...tab, loaded: true } : tab));
			}}
			onclosetab={closeFrameTab}
			onminimize={minimizeFrame}
			oncloseall={closeAllFrames}
		/>
	{/if}

	<AppearancePanel
		appearance={settings}
		title={data.title}
		pending={Object.keys(pendingSettings).length}
		ondiscard={discardSettings}
		onsave={data.edit.enabled ? saveSettings : undefined}
		ambiances={data.ambiances}
		onambiances={data.edit.enabled ? saveAmbiances : undefined}
		reports={data.reports}
		diagnose={data.assistant ? data.diagnose : null}
		onwrite={data.edit.enabled ? writeAtOnce : undefined}
		saveMessage={settingsMessage}
		auth={data.auth}
		{version}
		about={data.about}
		ontest={toggleAlertTest}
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
	/* L'en-tête en bas, le bandeau en haut : la page se lit à l'envers, les cartes restent au milieu. */
	.head-low .shell > :global(.head) {
		order: 1;
	}
	.head-low .sheet > :global(.ticker) {
		order: -1;
		border-top: 0;
		border-bottom: 1px solid var(--color-line);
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
		/* `?shift=1` : quelques pixels de décalage, changés toutes les deux minutes (Kiosk.svelte). */
		translate: var(--kiosk-shift, none);
		display: flex;
		flex-direction: column;
		gap: 1rem;
		padding: 1rem 1.25rem;
	}
	/* Carte figée : l'information reste lisible, mais ne se fait plus passer pour du direct. */
	.slot {
		position: relative;
	}
	/* La carte activée au doigt : son liseré prend l'accent. */
	.slot.touched :global(.cw-panel) {
		--color-line: var(--acc);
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
	.welcome-banner {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.55rem 0.9rem;
		padding: 0.5rem 0.85rem;
		border: 1px solid color-mix(in srgb, var(--acc) 35%, transparent);
		background: linear-gradient(
			90deg,
			color-mix(in srgb, var(--acc) 9%, transparent) 0%,
			rgb(0 0 0 / 0.82) 55%
		);
		color: var(--color-bright);
	}
	.welcome-tag {
		color: var(--acc);
		font-size: var(--text-micro);
		font-weight: 700;
		letter-spacing: 0.14em;
	}
	.welcome-text {
		flex: 1 1 16rem;
		color: var(--color-ink);
		font-size: 0.92rem;
	}
	.welcome-cta {
		padding: 0.25rem 0.7rem;
		border: 1px solid var(--acc);
		background: color-mix(in srgb, var(--acc) 12%, transparent);
		color: var(--acc);
		font-size: var(--text-micro);
		font-weight: 700;
		letter-spacing: 0.12em;
		text-decoration: none;
		white-space: nowrap;
	}
	.welcome-cta:hover,
	.welcome-cta:focus-visible {
		background: var(--acc);
		color: #000;
	}
	.welcome-exit {
		padding: 0.25rem 0.7rem;
		border: 1px solid color-mix(in srgb, var(--sec) 55%, transparent);
		background: color-mix(in srgb, var(--sec) 10%, transparent);
		color: var(--sec);
		font-size: var(--text-micro);
		font-weight: 700;
		letter-spacing: 0.12em;
		white-space: nowrap;
		cursor: pointer;
	}
	.welcome-exit:hover,
	.welcome-exit:focus-visible {
		background: var(--sec);
		color: #000;
	}
	.welcome-close {
		padding: 0.15rem 0.4rem;
		border: 0;
		background: transparent;
		color: var(--color-label);
		font-size: 0.85rem;
		cursor: pointer;
	}
	.welcome-close:hover,
	.welcome-close:focus-visible {
		color: var(--color-bright);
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
	/* Sur les côtés seulement : le titre des cartes de la première rangée dépasse du desk, vers le haut. */
	.viewport.clipped {
		overflow-x: clip;
	}
	/*
	 * Le serveur ne connaît pas l'écran : il rend la pile, que le plateau remplace dès que le navigateur
	 * l'a mesuré. Sur un écran large, elle ne doit pas se montrer : les cartes attendent, l'en-tête et le
	 * fond restent. Sur un écran étroit, la pile est la bonne.
	 */
	@media (min-width: 1181px) {
		.viewport > .track {
			transition: opacity 0.25s ease-out;
		}
		.viewport.unmeasured > .track {
			opacity: 0;
			pointer-events: none;
		}
		.viewport.unmeasured::before {
			/* Une étiquette, lisible sur tous les fonds. Au centre de l'écran, pas de `main` : la pile
			   invisible le fait bien plus haut que l'écran. */
			content: '>_ jack in';
			position: fixed;
			z-index: 1;
			top: 50%;
			left: 50%;
			translate: -50% -50%;
			padding: 0.45rem 1.1rem 0.45rem 0.9rem;
			background: var(--acc-fill);
			color: #000;
			clip-path: polygon(0 0, 100% 0, calc(100% - 0.6rem) 100%, 0 100%);
			font-family: var(--font-mono);
			font-size: 0.85rem;
			font-weight: 700;
			letter-spacing: 0.3em;
			text-transform: uppercase;
			animation: jack-in 1s steps(2, jump-none) infinite;
		}
	}
	@keyframes jack-in {
		50% {
			opacity: 0.35;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.viewport.unmeasured::before {
			animation: none;
		}
	}
	.track {
		position: relative;
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.desk {
		flex: 1;
		min-width: 0;
		padding-inline: 1.25rem;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		grid-template-rows: minmax(0, 1fr);
	}
	/* `.track.sliding` devant : sinon la règle de POULS (`:has(> .labels-host)`) garderait `position: relative`,
	   et le desk qui arrive perdrait la hauteur de celui qui part. */
	.track.sliding > .desk.leaving {
		position: absolute;
		inset: 0;
		pointer-events: none;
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
		position: relative;
		outline: 1px dashed rgb(255 255 255 / 0.28);
		background-image:
			linear-gradient(rgb(255 255 255 / 0.08) 1px, transparent 1px),
			linear-gradient(90deg, rgb(255 255 255 / 0.08) 1px, transparent 1px);
		background-size: calc((100% + var(--gap, 1rem)) / var(--cols))
			calc((100% + var(--gap, 1rem)) / var(--rows));
	}
	/* La vue en étiquettes prend la place du plateau. Sa hauteur ne vient pas de la mesure du plateau : en
	   édition, celle-ci dépendait de la vue, et les deux se poussaient sans fin (l'écran clignotait). */
	.labels-host {
		grid-column: 1 / -1;
		grid-row: 1 / -1;
		min-width: 0;
		min-height: 0;
	}
	/* Au-dessus de la largeur mobile, la page ne défile pas : la vue épouse le desk, hors du flux, et son contenu ne
	   peut pas le pousser (dans le flux, le desk prenait la hauteur de la vue, et la page défilait). */
	@media (min-width: 1181px) {
		.desk:has(> .labels-host) {
			position: relative;
		}
		.labels-host {
			position: absolute;
			inset: 0 1.25rem;
		}
	}
	/* Le plateau qui ne sert qu'à mesurer l'écran, sous une pile ou la vue en étiquettes : il ne se voit ni ne
	   se touche. Il épouse le desk (sans bas, il mesurait une rangée) ; sous 1180 px, sa hauteur vient de
	   `measurePlateau`. */
	.plateau.probe {
		position: absolute;
		inset: 0 1.25rem;
		visibility: hidden;
		pointer-events: none;
	}
	/* Dans la grille du desk, il se place dans sa zone, marges déjà retirées : comme le vrai plateau. */
	@media (min-width: 1181px) {
		.plateau.probe {
			inset: 0;
		}
	}
	.desk {
		position: relative;
	}
	.desk:not(.editing) {
		contain: layout style;
	}
	.desk:not(.editing) .plateau-cell {
		contain: layout style;
	}
	.desk.off {
		display: none;
	}
	/* Caché sans perdre sa mise en page : avec `display: none`, chaque carte se mesurait à 0, puis se refaisait en
	   entier au retour, et le glissement attendait. */
	@supports (content-visibility: hidden) {
		.desk.off {
			display: grid;
			position: absolute;
			inset: 0;
			content-visibility: hidden;
		}
		/* Posé au repos, après le glitch : évite de recalculer tout le desk quitté à l'arrivée.
		   Ses animations ne se dessinent plus, mais Chromium les faisait encore avancer : environ 1 % d'un cœur. */
		.desk.off.sleeping :global(*),
		.desk.off.sleeping :global(*::before),
		.desk.off.sleeping :global(*::after) {
			animation-play-state: paused !important;
		}
	}
	/* La carte remplit son rectangle, et devient un conteneur pour adapter son contenu à sa taille. */
	.plateau-cell > .slot {
		flex: 1;
		min-height: 0;
		container: card / size;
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
	.slot {
		flex: none;
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
	}
	/* Sous 1180 px, sans disposition à la taille de l'écran : une seule colonne qui défile, dans l'ordre
	   mobile de la config. */
	@media (max-width: 1180px) {
		.desk:not(.off) {
			display: flex;
			flex-direction: column;
			gap: 0.75rem;
		}
		.slot {
			order: var(--order);
		}
	}
	.frame-dock {
		display: flex;
		align-items: center;
		overflow-x: auto;
		scrollbar-width: none;
	}
	.frame-dock::-webkit-scrollbar {
		display: none;
	}
	.dock-pill {
		display: inline-flex;
		align-items: center;
		min-height: 1.7rem;
		padding: 0 0.5rem 0 0.65rem;
		background: rgb(255 255 255 / 0.13);
		color: var(--color-ink);
		font-size: 0.7rem;
		letter-spacing: 0.1em;
		flex: none;
	}
	.dock-pill:hover {
		background: rgb(255 255 255 / 0.22);
		color: var(--color-bright);
	}
	.dock-pill.active {
		background: var(--acc-fill);
		color: #000;
	}
	.dock-go {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		padding: 0.2rem 0.25rem;
		border: 0;
		background: transparent;
		color: inherit;
		font: inherit;
		font-weight: 700;
		cursor: pointer;
	}
	.dock-dot {
		width: 0.38rem;
		height: 0.38rem;
		border-radius: 999px;
		background: var(--sec);
	}
	.dock-pill.active .dock-dot {
		background: #000;
	}
	.dock-x {
		padding: 0.18rem 0.25rem 0.18rem 0.1rem;
		border: 0;
		background: transparent;
		color: inherit;
		font-size: 0.65rem;
		opacity: 0.7;
		cursor: pointer;
	}
	.dock-x:hover {
		opacity: 1;
	}
	.frame-dock-float {
		position: fixed;
		right: 1.25rem;
		bottom: 0.75rem;
		z-index: 30;
	}
	.empty-desk {
		position: absolute;
		inset: 0;
		margin: auto;
		width: min(28rem, calc(100% - 2rem));
		height: fit-content;
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		gap: 0.65rem;
		padding: 1.75rem 2rem;
		background: color-mix(in srgb, #090c14 calc(var(--card-opacity, 0.95) * 92%), transparent);
		border: 1px dashed color-mix(in srgb, var(--sec) 45%, transparent);
		clip-path: polygon(
			0 0,
			calc(100% - 14px) 0,
			100% 14px,
			100% 100%,
			14px 100%,
			0 calc(100% - 14px)
		);
		z-index: 4;
	}
	.empty-desk.in-stack {
		position: relative;
		margin: 3rem auto;
	}
	.empty-tag {
		padding: 0.25rem 0.75rem;
		background: linear-gradient(90deg, var(--acc), var(--sec));
		color: #06070c;
		font-weight: 700;
		font-size: 0.68rem;
		letter-spacing: 0.16em;
		clip-path: polygon(0 0, 100% 0, calc(100% - 8px) 100%, 0 100%);
	}
	.empty-title {
		margin: 0.2rem 0 0;
		font-size: 1.15rem;
		font-weight: 700;
		color: var(--color-bright);
	}
	.empty-desc {
		margin: 0;
		font-size: 0.88rem;
		line-height: 1.45;
		color: var(--color-ink);
	}
	.empty-cta {
		margin-top: 0.35rem;
		padding: 0.6rem 1.25rem;
		background: var(--acc);
		color: #06070c;
		border: none;
		font-weight: 700;
		font-size: 0.74rem;
		letter-spacing: 0.14em;
		cursor: pointer;
		clip-path: polygon(0 0, calc(100% - 8px) 0, 100% 8px, 100% 100%, 8px 100%, 0 calc(100% - 8px));
	}
	.empty-cta:hover {
		filter: brightness(1.08);
	}
	.build {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.45rem;
		margin-top: 0.6rem;
		padding-top: 0.9rem;
		border-top: 1px solid var(--color-line);
		width: 100%;
	}
	.build-label {
		font-size: 0.68rem;
		letter-spacing: 0.14em;
		color: var(--color-label);
	}
	.build .cw-chain {
		justify-content: center;
	}
	.build button:hover,
	.build button:focus-visible {
		background: rgb(255 255 255 / 0.16);
		color: #fff;
	}
	@media (pointer: coarse) {
		.build button {
			min-height: 44px;
		}
	}
</style>
