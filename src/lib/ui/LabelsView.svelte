<script>
	import { askAboutAlert, assistantPanel } from '#lib/assistant/panel.svelte.js';
	import { t } from '#lib/i18n/t.js';
	import BlackBox from '#lib/widgets/alerts/BlackBox.svelte';
	import HistoryDialog from '#lib/widgets/alerts/HistoryDialog.svelte';
	import { watchBoxes } from '#lib/widgets/alerts/boxes.svelte.js';
	import { slide } from 'svelte/transition';
	import { untrack } from 'svelte';
	import { autoScroll } from '#lib/fx/auto-scroll.js';
	import BarePanel from '#lib/ui/BarePanel.svelte';
	import Biotrace from '#lib/ui/Biotrace.svelte';
	import { hottest, leadsOf, pulseOf } from '#lib/widgets/biomonitor.js';
	import { cardSource, parseDataKey } from '#lib/config/instances.js';
	import { MUTE_DURATIONS, muteEnd, muteUntil } from '#lib/providers/mute.js';
	import CardMenu from '#lib/ui/CardMenu.svelte';
	import { placeMenu } from '#lib/ui/place-menu.js';
	import { decode } from '#lib/fx/decode.js';
	import { playUi } from '#lib/fx/ui-sound.js';
	import { elapsedLabel } from '#lib/freshness.js';
	import { glitchCard, glitchSection } from '#lib/fx/glitch.js';
	import { SOURCES } from '#lib/sources/index.js';
	import { CARD_SIZES, PLATEAU_CELL_REM } from '#lib/widgets/plateau.js';
	import { sceneLayout } from '#lib/widgets/scene.js';
	import { WIDGETS } from '#lib/widgets/registry.js';
	import { summaryOf } from '#lib/widgets/summary.js';
	import { CARD_CATEGORIES } from '#lib/widgets/types.js';
	import { hostOfCard } from '#lib/widgets/host.js';

	/**
	 * La vue en étiquettes d'un desk, en trois familles de cartes (`meta.family`). À gauche le dock : les sondes,
	 * rangées en socles, et l'activité (lecture, demandes) seulement quand il y en a ; une anomalie y est un bandeau,
	 * le reste se résume en une phrase par socle. À droite la scène : le biomoniteur (état, pouls, incidents), puis les
	 * vues en onglets (Services, l'accueil, avec météo, notes et liens ; Topologie, Flux…) et l'onglet des cartes
	 * ouvertes depuis le dock. Rien ne défile dans le dock : quand la place manque, il s'élargit. `hide` : les vues
	 * qu'on ne veut pas en onglet, les sondes qu'on ne veut au dock qu'en alerte ; `vital` : avec son biomoniteur, sinon une ligne d'état (les deux dans la roue
	 * crantée, au bout des onglets).
	 * @type {{
	 *   slots: import('#lib/widgets/layout.js').Slot[],
	 *   group?: string,
	 *   pinned?: string[],
	 *   hide?: string[],
	 *   vital?: boolean,
	 *   showDock?: boolean,
	 *   propsOf: (key: string) => any,
	 *   card: import('svelte').Snippet<[any]>,
	 *   animated: boolean,
	 *   active: boolean,
	 *   onsave?: (labels: { group?: string, pinned?: string[], hide?: string[], bio?: boolean, dock?: boolean }) => Promise<string | null>,
	 *   onadd?: (type: string) => Promise<string | null>,
	 *   onmute?: (id: string, until: number | null) => Promise<string>,
	 *   onoff?: (id: string) => Promise<string | null>,
	 *   off?: string[],
	 *   test?: boolean,
	 *   critical?: { id: string, title: string, meta?: string, href?: string, service?: string, seen?: boolean, since: number, fixed?: boolean }[],
	 *   onsee?: (ids: string[]) => void,
	 *   now?: number,
	 *   instances?: { name: string, kind: string }[]
	 * }}
	 * `critical` : les incidents critiques de la page (ceux de l'onglet ALERTE, absent de ce desk) ; `onsee` les
	 * dit vus, ce qui arrête les effets de l'alerte. `instances` : les sources déclarées, pour nommer celle d'une
	 * carte qui lit la première de son service. `off` : les sources déclarées éteintes, dont les cartes se taisent. `onadd` pose sur ce desk une carte de l'accueil qu'il n'a pas.
	 */
	let {
		slots,
		group = 'host',
		pinned = [],
		hide = [],
		vital = $bindable(true),
		showDock = true,
		propsOf,
		card,
		animated,
		active,
		onsave,
		onadd,
		onmute,
		onoff,
		off = [],
		test = false,
		critical = [],
		onsee,
		now = Date.now(),
		instances = []
	} = $props();
	const uid = $props.id();

	/** Les cartes ouvertes depuis le dock, dans l'onglet CARTES : les gardées au chargement. */
	let open = $state(/** @type {string[]} */ ([]));
	/** L'onglet de la scène : `home` (Services et l'accueil), la clé d'une vue, ou `cards`. */
	let scene = $state('home');
	let opened = false;
	$effect(() => {
		if (opened) return;
		opened = true;
		open = pinned.filter((key) => slots.some((slot) => slot.key === key));
		if (open.length) scene = 'cards';
	});
	/** Le choix de socles de cette visite, en attendant que le YAML le garde. */
	let chosenGroup = $state(/** @type {string | null} */ (null));
	// `triage`, l'ancien nom : les alertes passent en tête quels que soient les socles, il se lit comme HÔTE.
	const grouping = $derived((chosenGroup ?? group) === 'category' ? 'category' : 'host');
	/** Les onglets et les sondes retirés de cette visite, en attendant que le YAML les garde (ou pour elle seule, en lecture seule). */
	let chosenHide = $state(/** @type {string[] | null} */ (null));
	const hiding = $derived(chosenHide ?? hide);
	/** Le dock montré ou retiré pendant cette visite, en attendant que le YAML le garde. */
	let chosenDock = $state(/** @type {boolean | null} */ (null));
	const docking = $derived(chosenDock ?? showDock);
	let message = $state('');

	/**
	 * Le nom d'une carte : son titre (le sien pour une page ou une carte générée), en capitales pour les barres et
	 * les onglets, tel quel dans le dock ; et sa source quand elle en nomme une.
	 * @param {any} slot
	 */
	function nameOf(slot) {
		const name = slot.options?.title || (WIDGETS[slot.type]?.meta.title ?? slot.type);
		const { sources } = parseDataKey(slot.dataKey);
		const source = sources.length
			? sources.join('+')
			: (cardSource({ type: slot.type }, instances) ?? '');
		return { name, title: name.toUpperCase(), source: source.toUpperCase() };
	}
	/** La famille d'une carte : la carte générée n'est une sonde que si une condition peut la mettre en défaut. @param {any} slot */
	const familyOf = (slot) =>
		slot.type === 'api' && !slot.options?.alert ? 'view' : WIDGETS[slot.type].meta.family;

	/** Les machines qui portent chaque tuile, et leur genre, relevés par la carte Services. */
	const hosts = $derived(propsOf('services')?.data?.hosts ?? {});
	const machines = $derived(propsOf('services')?.data?.machines ?? {});

	/**
	 * Une carte dont toutes les sources sont éteintes exprès n'est pas en panne : ni vie ni panne, comme une carte
	 * sans relevé, et son tracé du biomoniteur se tait.
	 * @param {any} slot @param {import('#lib/widgets/summary.js').Summary} summary
	 * @returns {import('#lib/widgets/summary.js').Summary}
	 */
	function quiet(slot, summary) {
		if (summary.level !== 'down' || !off.length) return summary;
		const { sources } = parseDataKey(slot.dataKey);
		const names = sources.length ? sources : [cardSource({ type: slot.type }, instances)];
		return names.every((name) => name && off.includes(name))
			? { level: 'loading', text: t('éteint'), short: t('éteint') }
			: summary;
	}

	const labels = $derived(
		slots
			.filter((slot) => WIDGETS[slot.type])
			.map((slot) => {
				const category = WIDGETS[slot.type].meta.category ?? 'tools';
				return {
					slot,
					...nameOf(slot),
					family: familyOf(slot),
					category,
					host: hostOfCard(slot, { instances, hosts, machines, category }),
					summary: quiet(slot, summaryOf(slot.type, propsOf(slot.dataKey)))
				};
			})
			// Deux cartes du même titre (deux hyperviseurs) : chacune dit sa source.
			.map((label, i, all) => ({
				...label,
				twin: !!label.source && all.some((other) => other !== label && other.name === label.name)
			}))
			// Le test d'alerte des réglages : la première sonde tombe, pour voir.
			.map((label, i, all) =>
				test && label.slot === all.find((l) => l.family === 'probe')?.slot
					? {
							...label,
							summary: /** @type {import('#lib/widgets/summary.js').Summary} */ ({
								level: 'down',
								text: t('Test d’alerte'),
								short: 'TEST'
							})
						}
					: label
			)
	);
	/** @typedef {(typeof labels)[number]} Label */

	/** L'état qu'affiche le dock : une carte d'activité qui a quelque chose en cours est `live`. @param {Label} label */
	const levelOf = (label) =>
		label.family === 'live' && label.summary.level === 'ok' ? 'live' : label.summary.level;
	/** @param {Label} label */
	const alarm = (label) => label.summary.level === 'warn' || label.summary.level === 'down';
	/** Ce qui sort du résumé : une alerte, une panne, une activité. @param {Label} label */
	const hot = (label) => alarm(label) || levelOf(label) === 'live';
	/** @type {Record<string, number>} */
	const RANK = { down: 0, warn: 1, live: 2, ok: 3, loading: 3 };
	/** @param {Label} a @param {Label} b */
	const byRank = (a, b) => RANK[levelOf(a)] - RANK[levelOf(b)];

	/** Le dock : les sondes, et l'activité quand il y en a (une source tombée se montre aussi). */
	const probes = $derived(
		labels.filter(
			(label) =>
				label.family === 'probe' ||
				(label.family === 'live' && label.summary.level !== 'loading' && !label.summary.idle)
		)
	);
	/** Ce que le dock montre : une sonde retirée par la roue crantée n'y revient qu'en alerte. */
	const docked = $derived(
		probes.filter((label) => !hiding.includes(label.slot.key) || alarm(label))
	);
	/** Les onglets de vues, Services à part : il ouvre l'accueil. */
	const views = $derived(
		labels.filter((label) => label.family === 'view' && label.slot.type !== 'services')
	);
	/** Les vues en onglet : toutes, sauf celles qu'on a retirées par la roue crantée. */
	const shownViews = $derived(views.filter((label) => !hiding.includes(label.slot.key)));
	/** Ce qui accompagne Services dans l'accueil : météo, notes, liens, sauf ceux décochés dans la roue crantée. */
	const homeLabels = $derived(labels.filter((label) => label.family === 'home'));
	const rail = $derived(homeLabels.filter((label) => !hiding.includes(label.slot.key)));
	const servicesLabel = $derived(labels.find((label) => label.slot.type === 'services'));

	/* ---------- Le tiroir d'incident ---------- */
	/** Chaque panne à sa racine, avec ce qui tombe avec elle : la carte Services les calcule (`impactChain`). */
	const realIncidents = $derived(
		/** @type {import('#lib/providers/impact.js').Incident[]} */ (
			propsOf('services')?.data?.incidents ?? []
		)
	);
	/** Le test d'alerte des réglages : un incident fictif, sur de vraies tuiles, pour voir le tiroir. */
	const TEST_ROOT = 'test';
	const incidents = $derived.by(() => {
		if (!test) return realIncidents;
		const tiles = (propsOf('services')?.data?.services ?? []).slice(0, 3);
		/** @type {import('#lib/providers/impact.js').Incident} */
		const fake = {
			root: {
				name: TEST_ROOT,
				kind: 'container',
				reason: t('incident fictif, lancé depuis les réglages')
			},
			path: realIncidents[0]?.path ?? [{ name: t('hôte'), kind: 'host' }],
			touched: tiles.map((/** @type {any} */ tile) => ({
				name: tile.name,
				kind: /** @type {const} */ ('service'),
				down: true
			}))
		};
		return [fake, ...realIncidents];
	});
	/**
	 * L'alerte d'un incident, celle que `foldIncidents` lui donne : sa sourdine vaut pour la racine et tout ce
	 * qui tombe avec elle. @param {any} incident
	 */
	const alertIdOf = (incident) =>
		incident.root.name === TEST_ROOT
			? 'test'
			: `${incident.root.kind === 'service' ? 'service' : 'incident'}:${incident.root.name}`;
	/** Clé de capture Boîte Noire pour un incident (les conteneurs sans service dédié partagent `containers`). @param {any} incident */
	const boxIdOf = (incident) => {
		const direct = alertIdOf(incident);
		if (boxes.latest[direct]) return direct;
		if (incident.root.kind === 'container' && boxes.latest.containers) return 'containers';
		return direct;
	};
	/** L'incident critique de la page qui répond à une chaîne : son VU se pose sur elle. @param {any} incident */
	const alertOf = (incident) => critical.find((alert) => alert.id === alertIdOf(incident));
	/**
	 * Les incidents critiques sans chaîne (onduleur, disque, box, serveur perdu) : un maillon seul dans le
	 * tiroir. Le serveur perdu en tête, comme dans l'onglet ALERTE.
	 */
	const loose = $derived.by(() => {
		const chained = new Set(incidents.map(alertIdOf));
		return critical.filter((alert) => !chained.has(alert.id) && alert.id !== 'test');
	});
	/** @param {any} incident @returns {number} La fin de sa sourdine, ou 0. */
	const mutedOf = (incident) =>
		propsOf('alerts')?.data?.alerts?.find((/** @type {any} */ a) => a.id === alertIdOf(incident))
			?.muted ?? 0;
	let muteProblem = $state('');
	let offBusy = $state('');
	/** @param {string} id */
	async function markOff(id) {
		if (!onoff || offBusy) return;
		offBusy = id;
		muteProblem = (await onoff(id)) ?? '';
		offBusy = '';
	}
	/** @param {MouseEvent} event @param {string} id @param {number | null} until */
	async function mute(event, id, until) {
		if (!onmute) return;
		const menu = /** @type {HTMLElement} */ (event.currentTarget).closest('[popover]');
		muteProblem = await onmute(id, until);
		if (!muteProblem) /** @type {HTMLElement | null} */ (menu)?.hidePopover();
	}

	/** Le tiroir réduit, jusqu'à ce que les incidents changent. */
	let reducedFor = $state('');
	const incidentsKey = $derived(
		[...incidents.map((incident) => incident.root.name), ...loose.map((alert) => alert.id)].join(
			'|'
		)
	);
	const drawerCount = $derived(incidents.length + loose.length);
	/** La boîte noire de chaque incident du tiroir, et celle qu'on a ouverte. */
	const boxes = watchBoxes(() => drawerCount > 0);
	let boxOpen = $state('');
	let historyOpen = $state(false);
	const drawerOpen = $derived(drawerCount > 0 && reducedFor !== incidentsKey);
	const KINDS = {
		host: t('HÔTE'),
		guest: t('INVITÉ'),
		container: t('CONTENEUR'),
		service: t('SERVICE'),
		mount: t('MONTAGE')
	};
	const compact = (/** @type {string} */ text) => text.toLowerCase().replace(/[^a-z0-9]/g, '');
	/**
	 * Les cartes d'un maillon touché : celles de la source qui porte son nom (qBittorrent → Téléchargements).
	 * @param {string} name
	 */
	function cardsOf(name) {
		const id = compact(name);
		const source = SOURCES.find(
			(candidate) => compact(candidate.id) === id || compact(candidate.name ?? '') === id
		);
		if (!source?.cards?.length) return [];
		return slots.filter((slot) => {
			// Les compteurs informent, ils n'aident pas à comprendre une panne.
			if (slot.type === 'counters' || !source.cards?.includes(slot.type)) return false;
			const { sources } = parseDataKey(slot.dataKey);
			return !sources.length || sources.includes(source.id);
		});
	}
	/** Ce qu'un incident touche, les pannes d'abord, et les cartes qu'on peut ouvrir. @param {import('#lib/providers/impact.js').Incident} incident */
	function touchedOf(incident) {
		return [...incident.touched]
			.sort((a, b) => Number(b.down) - Number(a.down))
			.map((item) => ({ ...item, cards: cardsOf(item.name) }));
	}
	/** Les cartes touchées par un incident, une fois chacune. @param {import('#lib/providers/impact.js').Incident} incident */
	const cardsHit = (incident) => [
		...new Map(touchedOf(incident).flatMap((item) => item.cards.map((s) => [s.key, s]))).values()
	];
	/** Le tiroir affiche au plus six maillons touchés, puis « +N ». */
	const SHOWN_TOUCHED = 6;

	/* ---------- Le dock : bandeaux pour ce qui sort du rang, une phrase pour le reste ---------- */
	/**
	 * Une panne, une alerte : dans le dock, la racine d'un incident parle pour les sondes qu'elle fait tomber,
	 * rangées sous elle au lieu d'avoir chacune leur bandeau.
	 */
	const folds = $derived(
		incidents.map((incident) => {
			const keys = new Set(cardsHit(incident).map((slot) => slot.key));
			return { incident, items: docked.filter((label) => keys.has(label.slot.key) && hot(label)) };
		})
	);
	const folded = $derived(new Set(folds.flatMap((fold) => fold.items.map((l) => l.slot.key))));

	/**
	 * Les socles, sous les alertes (À SURVEILLER) : par machine (HÔTE), les machines d'abord puis les rubriques ;
	 * ou par rubrique. Une panne repliée suit le socle de sa première sonde.
	 * @param {Label[]} items @param {'host' | 'category'} by
	 */
	function socleList(items, by) {
		/** @type {Map<string, { id: string, key: string, name: string, badge: string, machine: boolean, items: Label[], folds: typeof folds }>} */
		const map = new Map();
		for (const label of items) {
			const id = by === 'category' ? label.category : label.host.name;
			const socle = map.get(id) ?? {
				id: `${by}:${id}`,
				key: id,
				name:
					by === 'category'
						? (CARD_CATEGORIES.find((c) => c.id === id)?.label ?? id.toUpperCase())
						: label.host.name,
				badge: by === 'category' ? '' : label.host.badge,
				machine: by === 'host' && label.host.machine,
				items: [],
				folds: []
			};
			socle.items.push(label);
			map.set(id, socle);
		}
		const order = CARD_CATEGORIES.map((c) => c.id);
		const list = [...map.values()].sort((a, b) =>
			by === 'category'
				? order.indexOf(a.key) - order.indexOf(b.key)
				: Number(b.machine) - Number(a.machine) || a.name.localeCompare(b.name)
		);
		for (const fold of folds) {
			const first = fold.items[0];
			list.find((socle) => first && socle.items.includes(first))?.folds.push(fold);
		}
		return list;
	}
	const watchItems = $derived(docked.filter(hot));
	/** Tiroir ouvert, le dock ne garde que les incidents qui touchent une sonde ; replié, un rappel compact suffit. */
	const visibleFolds = $derived(drawerOpen ? folds.filter((fold) => fold.items.length > 0) : folds);
	const socles = $derived(
		socleList(
			docked.filter((label) => !hot(label)),
			grouping
		)
	);
	const watchTitle = $derived.by(() => {
		const lives = watchItems.some((label) => levelOf(label) === 'live');
		const alarms = watchItems.some(alarm) || visibleFolds.length > 0;
		return alarms && lives
			? t('À SURVEILLER · EN COURS')
			: lives
				? t('EN COURS')
				: t('À SURVEILLER');
	});
	/**
	 * Où se trouve une sonde, écrit dans son bandeau : sa machine en tête (À SURVEILLER), sa source quand le socle est une
	 * rubrique ou une famille (le socle d'une machine la dit déjà). @param {Label} label @param {string} by
	 */
	function whereOf(label, by) {
		if (by === 'watch')
			return label.host.machine ? label.host.name : label.source || label.host.name;
		if (by === 'category') return label.host.machine ? label.host.name : label.source;
		return label.host.machine ? '' : label.source;
	}
	/** La valeur d'une sonde : son chiffre court, CPU et RAM pour un hyperviseur. @param {Label} label */
	function valueOf(label) {
		const { bars, short, text, level } = label.summary;
		if (bars) return bars.map(([key, ratio]) => `${key} ${Math.round(ratio * 100)} %`).join(' · ');
		if (short && short !== '—') return short;
		return text || WORDS[level];
	}
	/** La cause d'un bandeau : la phrase du résumé, quand elle dit plus que la valeur. @param {Label} label */
	function whyOf(label) {
		const text = decoding[label.slot.key] ?? label.summary.text;
		return text && text !== valueOf(label) ? text : '';
	}
	/** La jauge d'un bandeau : la proportion, la plus haute pour un hyperviseur. @param {Label} label */
	const ratioOf = (label) =>
		label.summary.bars
			? Math.max(...label.summary.bars.map(([, ratio]) => ratio))
			: label.summary.ratio;
	/** @param {number} ratio @param {string} [tone] */
	const gaugeTone = (ratio, tone = 'use') =>
		tone === 'use'
			? ratio >= 0.95
				? 'down'
				: ratio >= 0.85
					? 'warn'
					: 'calm'
			: tone === 'neutral'
				? 'neutral'
				: 'calm';
	/** @param {Label[]} items */
	function tallyOf(items) {
		/** @type {[string, string, string][]} */
		const kinds = [
			['ok', '●', t('OK')],
			['live', '▶', t('en cours')],
			['warn', '▲', t('en avertissement')],
			['down', '✕', t('en panne')]
		];
		return kinds
			.map(([level, glyph, word]) => ({
				level,
				glyph,
				word,
				count: items.filter((label) => (level === 'ok' ? !hot(label) : levelOf(label) === level))
					.length
			}))
			.filter((part) => part.count);
	}

	/* ---------- La scène : ligne d'état, onglets ---------- */
	/**
	 * Sous l'état, les cartes en alerte par leur nom, rangées par gravité : critique (`down`), puis faible priorité
	 * (`warn`) ; ou qu'il n'y a rien. Ce que montre le tiroir d'incident est critique aussi.
	 */
	const zenLines = $derived.by(() => {
		/** Le nom, et entre parenthèses la cause que la carte donne (« 7 bloqués »). @param {string} name @param {string} [cause] */
		const said = (name, cause) => (cause ? `${name} (${cause})` : name);
		/** @param {string} level */
		const namesOf = (level) =>
			labels
				// Une tuile de Services tombée est déjà un incident ; Alertes a son propre onglet juste dessous.
				.filter(
					(item) =>
						item.family !== 'none' &&
						item.slot.type !== 'services' &&
						item.slot.type !== 'alerts' &&
						item.summary.level === level &&
						!folded.has(item.slot.key)
				)
				.map((item) =>
					said(
						item.twin ? `${item.name} ${item.source}` : item.name,
						item.summary.short === '—' ? item.summary.text : valueOf(item)
					)
				);
		/** @param {string[]} names */
		const list = (names) =>
			names.slice(0, 3).join(' · ') + (names.length > 3 ? ` · +${names.length - 3}` : '');
		// Tiroir ouvert, les incidents sont déjà affichés juste dessous : inutile de les répéter dans l'en-tête.
		const drawerShown = bioOpen && drawerOpen;
		const lines = [
			{
				level: 'down',
				label: t('Alerte critique'),
				names: [
					...new Set([
						...(drawerShown
							? []
							: [
									...incidents.map((incident) =>
										said(
											incident.root.name,
											[
												incident.root.reason,
												cardsHit(incident).length &&
													t(
														{ one: '{n} carte touchée', other: '{n} cartes touchées' },
														{ n: cardsHit(incident).length }
													)
											]
												.filter(Boolean)
												.join(' · ')
										)
									),
									...loose.map((alert) => alert.service ?? alert.title)
								]),
						...namesOf('down')
					])
				]
			},
			{ level: 'warn', label: t('Avertissement'), names: namesOf('warn') }
		]
			.filter((line) => line.names.length)
			.map((line) => ({ ...line, text: list(line.names) }));
		if (lines.length) return lines;
		if (drawerCount > 0) return [];
		return [
			{
				level: 'ok',
				label: '',
				names: [],
				text: t(
					{ one: '{n} sonde, rien à signaler', other: '{n} sondes, rien à signaler' },
					{ n: probes.length }
				)
			}
		];
	});
	const worst = $derived.by(() => {
		if (
			drawerCount > 0 ||
			labels.some(
				(item) =>
					item.family !== 'none' && item.slot.type !== 'services' && item.summary.level === 'down'
			)
		) {
			return 'down';
		}
		if (
			labels.some(
				(item) =>
					item.family !== 'none' &&
					item.slot.type !== 'services' &&
					item.slot.type !== 'alerts' &&
					item.summary.level === 'warn'
			)
		) {
			return 'warn';
		}
		return 'ok';
	});
	const stateWord = $derived(
		worst === 'down' ? t('DÉGRADÉ') : worst === 'warn' ? t('FONCTIONNEL') : t('NOMINAL')
	);

	/* ---------- Le biomoniteur : la ligne d'état, son pouls, et le tiroir d'incident qui s'y ouvre ---------- */
	/** Les machines qui ont un CPU : une par source de carte Hyperviseur. */
	const bodies = $derived([
		...new Map(
			labels
				.filter((label) => label.slot.type === 'node')
				.map((label) => {
					const data = propsOf(label.slot.dataKey)?.data;
					const names = [data?.name, label.source].filter(Boolean);
					return [
						label.slot.dataKey,
						{
							names: names.length ? names : [label.name],
							cpu: data?.cpu,
							level: label.summary.level
						}
					];
				})
		).values()
	]);
	/** Ce qui est tombé : les racines et les incidents du tiroir, sinon les cartes en panne. */
	const fallen = $derived.by(() => {
		if (!drawerCount)
			return labels
				.filter((l) => l.family === 'probe' && l.slot.type !== 'node' && l.summary.level === 'down')
				.map((l) => (l.twin ? `${l.name} ${l.source}` : l.name));
		const known = new Set(bodies.flatMap(({ names }) => names.map((name) => compact(name))));
		const list = [
			...incidents.map((incident) => incident.root.name),
			...loose.map((alert) => {
				// « source:proxmox » : la machine de cette source, déjà là sous son nom.
				const id = alert.id.slice(alert.id.indexOf(':') + 1);
				return known.has(compact(id)) ? id : (alert.service ?? alert.title);
			})
		];
		// Tiroir ouvert, un conteneur sans sonde CPU n'ajoute pas de tracé plat redondant : il est déjà dans le tiroir.
		return drawerOpen ? list.filter((name) => known.has(compact(name))) : list;
	});
	const carriers = $derived(
		incidents.flatMap(({ path }) => path.filter(({ kind }) => kind === 'host').map((l) => l.name))
	);
	const bio = $derived(leadsOf(bodies, fallen, carriers));
	const pulse = $derived(pulseOf(bio.leads, worst));
	const heat = $derived.by(() => {
		/** @param {string} type */
		const dataOf = (type) =>
			labels.filter((l) => l.slot.type === type).map((l) => propsOf(l.slot.dataKey)?.data);
		return hottest(dataOf('node'), dataOf('storage'));
	});
	const healthy = $derived(probes.filter((label) => !alarm(label)).length);
	const allSeen = $derived.by(() => {
		const tracked = [...incidents.map(alertOf), ...loose].filter((alert) => alert !== undefined);
		return tracked.length > 0 && tracked.every((alert) => alert.seen || alert.fixed);
	});
	/** Marque une alerte vue et replie le tiroir quand c'était la dernière non vue. @param {any} alert */
	function markSeen(alert) {
		if (!onsee || !alert) return;
		onsee([alert.id]);
		const remaining = [...incidents.map(alertOf), ...loose].filter(
			(other) => other && !other.seen && !other.fixed && other.id !== alert.id
		);
		if (!remaining.length) reducedFor = incidentsKey;
	}
	/** Déplié à la main, hors incident ; `recovering` : encore ouvert le temps de voir le cœur repartir. */
	let unfolded = $state(false);
	let recovering = $state(false);
	const RECOVERY_MS = 3000;
	const bioOpen = $derived(
		drawerCount ? drawerOpen : vital && (unfolded || recovering) && bio.leads.length > 0
	);
	function toggleBio() {
		const opening = !bioOpen;
		if (drawerCount) reducedFor = drawerOpen ? incidentsKey : '';
		else {
			unfolded = !bioOpen;
			recovering = false;
		}
		playUi(opening ? 'open' : 'close');
	}
	let wasDrawn = false;
	$effect(() => {
		const drawn = drawerOpen;
		const back = wasDrawn && !drawn && !drawerCount;
		wasDrawn = drawn;
		if (!back || !untrack(() => animated)) return;
		recovering = true;
		const timer = setTimeout(() => (recovering = false), RECOVERY_MS);
		return () => {
			clearTimeout(timer);
			recovering = false;
		};
	});

	/**
	 * Les onglets : Services (l'accueil), puis chaque vue. Pas de chiffre redondant : Services
	 * affiche déjà son bilan juste dessous ; seules les vues en défaut ou la topologie en panne portent un badge.
	 */
	const tabs = $derived([
		{
			id: 'home',
			label: servicesLabel ? 'SERVICES' : t('ACCUEIL'),
			badge: null
		},
		...shownViews.map((label) => ({
			id: label.slot.key,
			label: label.twin ? `${label.title} ${label.source}` : label.title,
			badge: alarm(label)
				? { level: label.summary.level, text: valueOf(label).toLowerCase() }
				: label.slot.type === 'topology' && incidents.length
					? { level: 'down', text: t('alert.down.short', { n: incidents.length }) }
					: null
		}))
	]);
	const viewSlot = $derived(shownViews.find((label) => label.slot.key === scene)?.slot);
	// Une vue qui disparaît (desk modifié) : retour à l'accueil.
	$effect(() => {
		if (scene !== 'home' && scene !== 'cards' && !viewSlot) scene = 'home';
	});

	/* ---------- Ouvrir, fermer, garder ---------- */
	const openSlots = $derived(
		open.map((key) => slots.find((slot) => slot.key === key)).filter((slot) => slot !== undefined)
	);
	let jacking = $state('');
	/** Une sonde cliquée : sa carte s'ouvre dans l'onglet CARTES ; déjà sous les yeux, elle se ferme. @param {string} key */
	function toggle(key) {
		if (open.includes(key) && (scene === 'cards' || !wide)) {
			close(key);
			return;
		}
		if (wide) scene = 'cards';
		if (open.includes(key)) return;
		open = [...open, key];
		if (!animated) return;
		// Se brancher : la carte s'ouvre sous une ligne de balayage, et glitche une fois.
		jacking = key;
		setTimeout(() => {
			glitchCard(document.querySelector(`[data-scene="${CSS.escape(key)}"] section`));
		}, 60);
		setTimeout(() => {
			if (jacking === key) jacking = '';
		}, 420);
	}
	/** @param {string} key */
	function close(key) {
		open = open.filter((other) => other !== key);
		if (!open.length && scene === 'cards') scene = 'home';
	}
	/** @param {any[]} list */
	function openAll(list) {
		for (const slot of list) if (!open.includes(slot.key)) toggle(slot.key);
		if (wide && list.length) scene = 'cards';
	}
	function closeAll() {
		open = [];
		scene = 'home';
	}
	// Échap ferme les cartes et revient à Services, sauf dans un champ ou un menu ouvert.
	$effect(() => {
		if (!active) return;
		/** @param {KeyboardEvent} event */
		const onKey = (event) => {
			if (event.key !== 'Escape' || event.defaultPrevented) return;
			const target = /** @type {HTMLElement} */ (event.target);
			if (target.closest?.('input, textarea, select, [contenteditable], [popover], dialog')) return;
			if (!open.length && scene === 'home') return;
			closeAll();
		};
		addEventListener('keydown', onKey);
		return () => removeEventListener('keydown', onKey);
	});

	/** @param {{ group?: string, pinned?: string[], hide?: string[], bio?: boolean, dock?: boolean }} change */
	async function save(change) {
		if (!onsave) return;
		message =
			(await onsave({
				group: grouping,
				pinned,
				hide: hiding,
				bio: vital,
				dock: docking,
				...change
			})) ?? '';
	}
	/** Le biomoniteur, montré ou retiré. @param {boolean} on */
	function showBio(on) {
		vital = on;
		save({ bio: on });
	}
	/** Le dock, montré ou retiré. @param {boolean} on */
	function setDock(on) {
		chosenDock = on;
		save({ dock: on });
	}
	/** Les cartes du dock, l'activité au repos comprise, par ordre alphabétique : leurs cases de la roue crantée. */
	const dockChoices = $derived(
		labels
			.filter((label) => label.family === 'probe' || label.family === 'live')
			.sort((a, b) => a.title.localeCompare(b.title))
	);
	const dockShownCount = $derived(
		dockChoices.filter((label) => !hiding.includes(label.slot.key)).length
	);
	const tabsShownCount = $derived(views.filter((label) => !hiding.includes(label.slot.key)).length);
	const singleProbes = $derived(dockChoices.filter((label) => !label.twin));
	/** Sondes jumelles (ex. plusieurs Hyperviseurs) regroupées sur une rangée de segments. */
	const twinProbeGroups = $derived.by(() => {
		/** @type {Map<string, Label[]>} */
		const map = new Map();
		for (const label of dockChoices) {
			if (!label.twin) continue;
			const groupList = map.get(label.title) ?? [];
			groupList.push(label);
			map.set(label.title, groupList);
		}
		return [...map.entries()];
	});
	/** @type {HTMLElement | undefined} */
	let optionsBtn = $state();
	/** @type {HTMLElement | undefined} */
	let optionsMenu = $state();
	function placeOptions() {
		if (optionsBtn && optionsMenu) placeMenu(optionsBtn, optionsMenu, 6);
	}
	/** Affiche toutes les sondes au dock ou uniquement celles en alerte, en une seule écriture. @param {boolean} showAll */
	function setAllProbes(showAll) {
		const keys = new Set(dockChoices.map((label) => label.slot.key));
		const next = showAll
			? hiding.filter((key) => !keys.has(key))
			: [...new Set([...hiding, ...keys])];
		chosenHide = next;
		save({ hide: next });
	}
	/**
	 * Les cases ACCUEIL de la roue crantée : ses cartes, puis celles qu'on peut y poser (la météo, seulement
	 * avec sa source).
	 */
	const homeChoices = $derived([
		...homeLabels.map((label) => ({ key: label.slot.key, type: '', title: label.title })),
		...(onadd ? Object.entries(WIDGETS) : [])
			.filter(
				([type, { meta }]) =>
					meta.family === 'home' &&
					!homeLabels.some((label) => label.slot.type === type) &&
					(type !== 'weather' || instances.some((instance) => instance.kind === 'weather'))
			)
			.map(([type, { meta }]) => ({ key: type, type, title: meta.title.toUpperCase() }))
	]);
	/** Une carte de l'accueil cochée : celle qu'il n'a pas se pose sur ce desk. @param {{ key: string, type: string }} choice @param {boolean} shown */
	async function showHome(choice, shown) {
		if (!choice.type || !shown) return showLabel(choice.key, shown);
		message = (await onadd?.(choice.type)) ?? '';
		if (!message && hiding.includes(choice.key)) showLabel(choice.key, true);
	}
	/** Une vue ou une sonde cochée ou décochée dans la roue crantée. @param {string} key @param {boolean} shown */
	function showLabel(key, shown) {
		const next = shown ? hiding.filter((other) => other !== key) : [...hiding, key];
		chosenHide = next;
		save({ hide: next });
	}
	/** @param {string} key */
	function pin(key) {
		const next = pinned.includes(key) ? pinned.filter((other) => other !== key) : [...pinned, key];
		save({ pinned: next });
	}
	/** @param {string} next */
	function regroup(next) {
		if (next !== grouping) playUi('tab');
		chosenGroup = next;
		save({ group: next });
	}

	/* ---------- Le dock tient sur l'écran ---------- */
	/** @type {HTMLElement | undefined} */
	let dock = $state();
	/** @type {HTMLElement | undefined} */
	let view = $state();
	/**
	 * Chaque cran, du moins au plus coûteux : un dock plus large, puis ses socles et ses bandeaux sur deux
	 * colonnes, puis des bandeaux sans leur cause (la fiche de survol et le biomoniteur la gardent).
	 */
	const STEPS = [
		['', '28%'],
		['', '33%'],
		['', '40%'],
		['two', '40%'],
		['two terse', '40%']
	];
	/** @type {HTMLElement | undefined} */
	let toolsBox = $state();
	/** @type {HTMLElement | undefined} */
	let stateBox = $state();
	/**
	 * Le dock s'élargit par crans jusqu'à tenir. En chemin, la première boîte du dock et la barre d'onglets
	 * partent à la même hauteur (`--pad-dock`, `--pad-scene`). Côte à côte seulement, et tant que le dock tient
	 * ainsi : sinon le dock d'abord, rien n'y défile.
	 */
	function fit() {
		if (!dock || !view || !active) return;
		for (const aligned of [true, false]) {
			for (const [level, width] of STEPS) {
				dock.dataset.fit = level;
				view.style.setProperty('--dock', width);
				view.style.setProperty('--pad-dock', '0px');
				view.style.setProperty('--pad-scene', '0px');
				// La première boîte du dock (bandeau, incident ou socle) et ce qui suit le biomoniteur (les onglets)
				// partent à la même hauteur : le plus haut des deux descend.
				const first = dock.querySelector('.ban, .inc, .socle');
				const next = stateBox?.nextElementSibling;
				if (aligned && wide && first && next) {
					// Ouvert, le biomoniteur pousse les onglets : le dock reste où il était, replié.
					const deep = stateBox?.querySelector('.bio-deep');
					const gap =
						first.getBoundingClientRect().top -
						next.getBoundingClientRect().top +
						(deep?.getBoundingClientRect().height ?? 0);
					view.style.setProperty(gap > 0 ? '--pad-scene' : '--pad-dock', `${Math.abs(gap)}px`);
				}
				if (dock.scrollHeight <= dock.clientHeight + 1) return;
			}
		}
	}
	$effect(() => {
		void socles;
		void watchItems;
		void folds;
		void active;
		// Le biomoniteur change de hauteur avec ce qu'il dit.
		void zenLines;
		void vital;
		void wide;
		void docking;
		fit();
	});
	$effect(() => {
		if (!view) return;
		const observer = new ResizeObserver(() => fit());
		observer.observe(view);
		return () => observer.disconnect();
	});

	/* ---------- Une alerte qui naît : un glitch, une fois, et sa cause se décode ---------- */
	let seen = /** @type {Set<string> | null} */ (null);
	let decoding = $state(/** @type {Record<string, string>} */ ({}));
	$effect(() => {
		const now = new Set(labels.filter(alarm).map((item) => item.slot.key));
		const before = seen;
		seen = now;
		// Au premier relevé, rien ne naît : ce qui est déjà en alerte l'était avant l'arrivée.
		if (!before || !animated) return;
		for (const key of now) {
			if (before.has(key)) continue;
			const text = labels.find((item) => item.slot.key === key)?.summary.text ?? '';
			requestAnimationFrame(() => {
				const row = dock?.querySelector(`[data-label="${CSS.escape(key)}"]`);
				if (row) glitchSection(row);
			});
			decode(text, 520, (frame) => (decoding = { ...decoding, [key]: frame }));
			setTimeout(() => {
				const { [key]: _, ...others } = decoding;
				decoding = others;
			}, 560);
		}
	});

	/* ---------- La fiche de survol ---------- */
	let hud = $state(/** @type {null | { label: any, x: number, y: number }} */ (null));
	/** @type {HTMLElement | undefined} */
	let hudBox = $state();
	/** @param {Event} event @param {any} label */
	function showHud(event, label) {
		const box = /** @type {HTMLElement} */ (event.currentTarget).getBoundingClientRect();
		hud = { label, x: box.right + 10, y: box.top + box.height / 2 };
	}
	$effect(() => {
		if (!hud || !hudBox) return;
		// Pas de place à droite : la fiche passe à gauche de l'étiquette ; elle reste dans l'écran.
		const width = hudBox.offsetWidth;
		const height = hudBox.offsetHeight;
		if (hud.x + width > innerWidth - 8) hudBox.style.left = `${Math.max(8, hud.x - width - 20)}px`;
		hudBox.style.top = `${Math.min(innerHeight - height - 8, Math.max(8, hud.y - height / 2))}px`;
	});
	/** @type {Record<string, string>} */
	const WORDS = {
		ok: t('EN ORDRE'),
		live: t('EN COURS'),
		warn: t('AVERTISSEMENT'),
		down: t('EN PANNE'),
		loading: t('RELEVÉ EN COURS')
	};

	/* ---------- L'onglet CARTES : une grille qui le remplit, sans trou ni défilement ---------- */
	/** @type {HTMLElement | undefined} */
	let grid = $state();
	let gridBox = $state({ width: 0, height: 0, rem: 16 });
	$effect(() => {
		if (!grid) return;
		const node = grid;
		const read = () => {
			const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
			gridBox = { width: node.clientWidth, height: node.clientHeight, rem };
		};
		const observer = new ResizeObserver(read);
		observer.observe(node);
		read();
		return () => observer.disconnect();
	});
	/** Sur un écran étroit, la vue s'empile et défile : les cartes s'ouvrent sous leur sonde. */
	let wide = $state(true);
	$effect(() => {
		const query = matchMedia('(min-width: 761px)');
		const read = () => (wide = query.matches);
		read();
		query.addEventListener('change', read);
		return () => query.removeEventListener('change', read);
	});
	const useGrid = $derived(wide && gridBox.width > 200 && gridBox.height > 120);
	const layout = $derived(
		useGrid
			? sceneLayout(
					openSlots.map((slot) => ({ key: slot.key, type: slot.type })),
					{ ...gridBox, gap: 0.75 * gridBox.rem, bar: 2 * gridBox.rem },
					pinned
				)
			: null
	);
	// Plus de place : la carte ouverte le plus tôt (et non gardée) se ferme, et le dit.
	$effect(() => {
		const closed = layout?.closed ?? [];
		if (!closed.length) return;
		const names = closed
			.map((key) => slots.find((slot) => slot.key === key))
			.filter((slot) => slot !== undefined)
			.map((slot) => nameOf(slot).title);
		open = open.filter((key) => !closed.includes(key));
		message = `Plus de place : ${names.join(', ')} refermée${names.length > 1 ? 's' : ''}.`;
		setTimeout(() => (message = ''), 4000);
	});
	/** @param {string} key */
	const placeOf = (key) => layout?.items.find((item) => item.key === key);
	/** @param {string} key */
	function cellStyle(key) {
		const at = placeOf(key);
		return at ? `grid-column:${at.x + 1} / span ${at.w};grid-row:${at.y + 1}` : '';
	}

	/** Sous sa sonde, au téléphone : toute la largeur, sa hauteur d'ajout. @param {string} type */
	const heightOf = (type) =>
		`height:${(CARD_SIZES[type]?.def ?? [18, 10])[1] * PLATEAU_CELL_REM}rem`;

	/** La place d'une carte ouverte : sa taille d'ajout, sans dépasser la scène. @param {string} type */
	function sizeOf(type) {
		const [w, h] = CARD_SIZES[type]?.def ?? [18, 10];
		return `width:min(100%, ${w * PLATEAU_CELL_REM}rem);height:${h * PLATEAU_CELL_REM}rem`;
	}
</script>

{#snippet boxButton(/** @type {string} */ id)}
	{#if boxes.latest[id]}
		<button
			type="button"
			class="cw-blackbox"
			title={t('Capture enregistrée par Preemdesk à l’apparition de la panne')}
			onclick={() => (boxOpen = boxes.latest[id])}>{t('BOÎTE NOIRE')}</button
		>
	{/if}
{/snippet}

{#snippet offButton(/** @type {string} */ id, /** @type {string} */ name)}
	{#if onoff && id}
		<button
			type="button"
			class="incident-action font-mono"
			disabled={offBusy === id}
			title={t('Déclarer éteint')}
			aria-label={t('Déclarer éteint {name}', { name })}
			onclick={() => markOff(id)}
		>
			<svg viewBox="0 0 24 24" aria-hidden="true">
				<path d="M12 3v9M6.5 7a8 8 0 1 0 11 0" />
			</svg>
			<span>{t('DÉCLARER ÉTEINT')}</span>
		</button>
	{/if}
{/snippet}

{#snippet talkButton(/** @type {any} */ alert)}
	{#if alert && assistantPanel.available}
		<button
			type="button"
			class="incident-action font-mono"
			title={t('Ouvre l’assistant sur cette panne')}
			onclick={() => askAboutAlert(alert, boxes.latest[alert.id])}>{t('ENVOYER À L’IA')}</button
		>
	{/if}
{/snippet}

{#snippet seeButton(/** @type {any} */ alert)}
	{#if alert && !alert.fixed && onsee}
		<button
			type="button"
			class="incident-action font-mono"
			disabled={alert.seen}
			onclick={() => markSeen(alert)}>{alert.seen ? `${t('VU')} ✓` : t('VU')}</button
		>
	{/if}
{/snippet}

<!-- Une carte ouverte : sa barre (nom, GARDER, fermer) et la carte. Au téléphone, sous sa sonde. -->
{#snippet openCard(/** @type {any} */ slot, /** @type {string} */ style, inline = false)}
	{@const { title, source } = nameOf(slot)}
	<div class="scene-cell" class:inline class:jack={jacking === slot.key} {style}>
		<div class="scene-bar font-mono">
			<span class="scene-name">{title}{source ? ` // ${source}` : ''}</span>
			{#if onsave}
				<button
					type="button"
					aria-pressed={pinned.includes(slot.key)}
					title={t('Garder ouverte au chargement')}
					onclick={() => pin(slot.key)}
					>{pinned.includes(slot.key) ? `◆ ${t('GARDÉE')}` : `◇ ${t('GARDER')}`}</button
				>
			{/if}
			<button
				type="button"
				onclick={() => close(slot.key)}
				aria-label={t('Fermer {title}', { title })}>✕</button
			>
		</div>
		<div class="scene-card" data-scene={slot.key}>{@render card(slot)}</div>
	</div>
{/snippet}

<!-- Un incident critique sans chaîne : son titre, depuis quand, ses cartes, son lien, VU. -->
{#snippet lone(/** @type {any} */ alert)}
	{@const cards = cardsOf(alert.service ?? alert.id.split(':')[1] ?? '')}
	<div class="incident">
		<div class="incident-head">
			<span class="tag font-mono">INCIDENT</span>
			<h2>{alert.title}</h2>
			<span class="why font-mono">
				{[alert.meta, t('depuis {elapsed}', { elapsed: elapsedLabel(now - alert.since) })]
					.filter(Boolean)
					.join(' · ')}
			</span>
			<div class="incident-actions">
				{@render seeButton(alert)}
				{@render boxButton(alert.id)}
				{#if typeof alert.id === 'string' && (alert.id.startsWith('service:') || alert.id.startsWith('incident:'))}
					{@render offButton(alert.id, alert.title)}
				{/if}
				{@render talkButton(alert)}
				{#each cards as slot (slot.key)}
					<button type="button" class="incident-action font-mono" onclick={() => openAll([slot])}
						>{nameOf(slot).title} ↗</button
					>
				{/each}
				{#if alert.href}
					<a
						class="incident-action font-mono"
						href={alert.href}
						target="_blank"
						rel="noopener noreferrer">{t('OUVRIR')} ↗</a
					>
				{/if}
			</div>
		</div>
	</div>
{/snippet}

<!-- Une jauge en segments : verte atténuée au calme, orange dès 85 %, rouge dès 95 % (`tone: use`). -->
{#snippet gauge(/** @type {number} */ ratio, /** @type {string | undefined} */ tone)}
	<span class="g {gaugeTone(ratio, tone)}" aria-hidden="true"
		><i style="width:{Math.max(0, Math.min(100, Math.round(ratio * 100)))}%"></i></span
	>
{/snippet}

{#snippet led(/** @type {string} */ level)}
	{#if level === 'live'}
		<span class="eq" aria-hidden="true"><i></i><i></i><i></i></span>
	{:else}
		<span class="led {level}" data-state={level} aria-hidden="true"></span>
	{/if}
{/snippet}

{#snippet tally(/** @type {Label[]} */ items)}
	{@const parts = tallyOf(items)}
	<span class="tally font-mono" aria-label={parts.map((p) => `${p.count} ${p.word}`).join(', ')}>
		{#each parts as part (part.level)}<span class={part.level}>{part.glyph} {part.count}</span
			>{/each}
	</span>
{/snippet}

<!-- Au téléphone, la carte d'une sonde s'ouvre sous elle. -->
{#snippet under(/** @type {Label} */ label)}
	{#if !wide && open.includes(label.slot.key)}
		{@render openCard(label.slot, heightOf(label.slot.type), true)}
	{/if}
{/snippet}

<!-- Un bandeau : ce qui sort du rang, sur toute la largeur ; nom, où, jauge et valeur, puis la cause. -->
{#snippet banner(/** @type {Label} */ label, /** @type {string} */ where)}
	{@const level = levelOf(label)}
	{@const ratio = ratioOf(label)}
	{@const why = whyOf(label)}
	<button
		type="button"
		class="ban {level}"
		data-label={label.slot.key}
		aria-expanded={open.includes(label.slot.key)}
		aria-label="{label.name}{where ? `, ${where}` : ''} : {valueOf(label)}{why ? `, ${why}` : ''}"
		onclick={() => toggle(label.slot.key)}
		onpointerenter={(event) => showHud(event, label)}
		onpointerleave={() => (hud = null)}
		onfocus={(event) => showHud(event, label)}
		onblur={() => (hud = null)}
	>
		{@render led(level)}
		<span class="bn"
			><span class="nm">{label.name}</span>{#if where}<span class="where font-mono">{where}</span
				>{/if}</span
		>
		{#if ratio !== undefined}{@render gauge(ratio, label.summary.tone)}{:else}<span></span>{/if}
		<span class="v font-mono">{valueOf(label)}</span>
		{#if why}<span class="why font-mono">{why}</span>{/if}
	</button>
	{@render under(label)}
{/snippet}

<!-- Une sonde au calme : son nom et sa valeur, dans la phrase de son socle ; sa jauge soulignée. -->
{#snippet frag(/** @type {Label} */ label, twin = false)}
	{@const { bars, short, ratio, tone, level } = label.summary}
	<button
		type="button"
		class="frag"
		class:loading={level === 'loading'}
		data-label={label.slot.key}
		aria-expanded={open.includes(label.slot.key)}
		aria-label="{label.name}{twin ? ` ${label.source}` : ''} : {valueOf(label)}"
		onclick={() => toggle(label.slot.key)}
		onpointerenter={(event) => showHud(event, label)}
		onpointerleave={() => (hud = null)}
		onfocus={(event) => showHud(event, label)}
		onblur={() => (hud = null)}
	>
		<span class="fn"
			>{label.name}{#if twin}<small class="font-mono">{label.source}</small>{/if}</span
		>
		{#if bars}
			{#each bars as [key, part] (key)}
				<span class="fv font-mono"
					>{key}
					{Math.round(part * 100)} %<span class="ug">{@render gauge(part, 'use')}</span></span
				>
			{/each}
		{:else if short && short !== '—'}
			<span class="fv font-mono"
				>{short}{#if ratio !== undefined}<span class="ug">{@render gauge(ratio, tone)}</span
					>{/if}</span
			>
		{/if}
	</button>
	{@render under(label)}
{/snippet}

<!-- Une panne repliée : sa racine, cliquable (elle rouvre le tiroir), et les sondes qu'elle fait tomber. -->
{#snippet fold(/** @type {(typeof folds)[number]} */ { incident, items })}
	{@const since = alertOf(incident)?.since}
	{@const touched = incident.touched.length}
	<div class="inc">
		<button
			type="button"
			class="inc-h"
			aria-label={touched
				? t('Incident : {name}, {count}. Ouvrir le tiroir', {
						name: incident.root.name,
						count: t({ one: '{n} touché', other: '{n} touchés' }, { n: touched })
					})
				: t('Incident : {name}. Ouvrir le tiroir', { name: incident.root.name })}
			onclick={() => (reducedFor = '')}
		>
			{@render led('down')}
			<span class="bn"
				><span class="nm">{incident.root.name}</span><span class="where font-mono"
					>INCIDENT{since
						? ` · ${t('depuis {elapsed}', { elapsed: elapsedLabel(now - since) }).toUpperCase()}`
						: ''}</span
				></span
			>
			<span></span>
			<span class="v font-mono"
				>{touched ? t({ one: '{n} touché', other: '{n} touchés' }, { n: touched }) : ''}</span
			>
			{#if incident.root.reason}<span class="why font-mono">{incident.root.reason}</span>{/if}
		</button>
		{#if items.length}
			<div class="frags inc-f">
				{#each items as label (label.slot.key)}{@render frag(label)}{/each}
			</div>
		{/if}
	</div>
{/snippet}

<!-- Un socle : une machine ou une famille ; ses replis et ses bandeaux, puis le résumé du reste. -->
{#snippet socle(/** @type {(typeof socles)[number]} */ s, /** @type {string} */ by, quiet = false)}
	{@const hotItems = s.items.filter((l) => hot(l) && !folded.has(l.slot.key)).sort(byRank)}
	{@const calm = s.items.filter((l) => !hot(l))}
	{@const twins = by !== 'host'}
	{#if s.items.length === 1 && calm.length === 1 && !s.folds.length}
		<!-- Une seule sonde au calme : le socle tient sur une ligne. -->
		<section class="socle one" class:quiet aria-label={s.name}>
			<span class="host">{s.name}</span>
			{#if s.badge}<span class="badge font-mono">{s.badge}</span>{:else}<span></span>{/if}
			<div class="frags">{@render frag(calm[0], twins && calm[0].twin)}</div>
		</section>
	{:else}
		<section class="socle" class:quiet aria-label={s.name}>
			<div class="so-h">
				<span class="host">{s.name}</span>
				{#if s.badge}<span class="badge font-mono">{s.badge}</span>{/if}
				{@render tally(s.items)}
			</div>
			<div class="so-b">
				{#each s.folds as item (item.incident.root.name)}{@render fold(item)}{/each}
				{#each hotItems as label (label.slot.key)}{@render banner(label, whereOf(label, by))}{/each}
				{#if calm.length}
					<div class="frags">
						{#each calm as label (label.slot.key)}{@render frag(label, twins && label.twin)}{/each}
					</div>
				{/if}
			</div>
		</section>
	{/if}
{/snippet}

<div class="labels" class:animated class:dockless={!docking} bind:this={view}>
	<aside class="dock" bind:this={dock} aria-label={t('Sondes')} data-fit="">
		<div class="dock-tools" bind:this={toolsBox}>
			<span class="font-mono text-micro text-label" id="{uid}-group">{t('SOCLES')}</span>
			<div class="seg" role="group" aria-labelledby="{uid}-group">
				{#each [['host', t('HÔTE')], ['category', t('RUBRIQUE')]] as [id, text] (id)}
					<button
						type="button"
						class="font-mono"
						aria-pressed={grouping === id}
						onclick={() => regroup(id)}>{text}</button
					>
				{/each}
			</div>
			{#if message}<span class="message" role="alert">{message}</span>{/if}
		</div>
		{#if watchItems.length || visibleFolds.length}
			<section class="sec watch" aria-label={watchTitle}>
				<h3 class="sec-h">
					<span>{watchTitle}</span><span class="rule" aria-hidden="true"></span>
					{#if visibleFolds.length}
						<span class="tally font-mono"><span class="down">✕ {visibleFolds.length}</span></span>
					{/if}
					{@render tally(watchItems)}
				</h3>
				<div class="so-b">
					{#each visibleFolds as item (item.incident.root.name)}
						{#if !drawerOpen && !item.items.length}
							<button
								type="button"
								class="inc-compact font-mono"
								onclick={() => (reducedFor = '')}
								aria-label={t('Incident : {name}. Ouvrir le tiroir', {
									name: item.incident.root.name
								})}
							>
								{@render led('down')}
								<span class="inc-compact-name">{item.incident.root.name}</span>
								<span aria-hidden="true">▸</span>
							</button>
						{:else}
							{@render fold(item)}
						{/if}
					{/each}
					{#each watchItems
						.filter((l) => !folded.has(l.slot.key))
						.sort(byRank) as label (label.slot.key)}
						{@render banner(label, whereOf(label, 'watch'))}
					{/each}
				</div>
			</section>
		{/if}
		{#if socles.length}
			<section class="sec" aria-label={t('Nominal')}>
				<h3 class="sec-h">
					<span>{t('NOMINAL')}</span><span class="rule" aria-hidden="true"></span>
					{@render tally(socles.flatMap((s) => s.items))}
				</h3>
				<div class="flow">
					{#each socles as s (s.id)}{@render socle(s, grouping, true)}{/each}
				</div>
			</section>
		{/if}
		{#if !probes.length}<p class="quiet font-mono">
				{t('Aucune sonde sur les autres desks.')}
			</p>{/if}
	</aside>

	<div class="scene" aria-label={t('Scène')}>
		<section
			class="bio {worst}"
			class:open={bioOpen}
			class:plain={!vital}
			aria-label={vital ? t('Biomoniteur') : t('État du système')}
			bind:this={stateBox}
		>
			<div class="bio-plate">
				<div class="bio-head">
					{#if vital}<i class="bio-led" data-state={worst} aria-hidden="true"></i>{/if}
					<div class="bio-say">
						{#if vital}<span class="bio-name font-mono"
								>{t('BIOMONITEUR')}{allSeen ? ` · ${t('VU')} ✓` : ''}</span
							>{/if}
						<p class="zen-title">{vital ? '' : `${t('SYSTÈME')} : `}<strong>{stateWord}</strong></p>
						{#if zenLines.length}
							<div class="zen-lines">
								{#each zenLines as line (line.level)}
									<p class="zen-line {line.level}">
										{#if line.label}<span>{line.label} :</span>{/if}
										<strong>{line.text}</strong>
									</p>
								{/each}
							</div>
						{/if}
					</div>
					{#if vital}
						{#if !bioOpen}<div class="bio-screen"><Biotrace leads={[pulse]} /></div>{/if}
						<dl class="bio-vitals font-mono">
							{#if bodies.length}
								<div>
									<dt>{t('RYTHME')}</dt>
									<dd class={pulse.state}>{pulse.bpm ?? '--'} <small>bpm</small></dd>
								</div>
							{/if}
							{#if probes.length}
								<div>
									<dt>{t('SONDES')}</dt>
									<dd class={healthy < probes.length ? worst : 'ok'}>{healthy}/{probes.length}</dd>
								</div>
							{/if}
							{#if heat}
								<div>
									<dt>{t('TEMP. MAX')}</dt>
									<dd class={heat.warn ? 'warn' : 'ok'}>{heat.value}°</dd>
								</div>
							{/if}
						</dl>
					{/if}
					<div class="bio-actions">
						<button
							type="button"
							class="bio-history font-mono"
							title={t('Historique des alertes, disponibilité et captures de la boîte noire')}
							aria-label={t('Historique des alertes, disponibilité et captures de la boîte noire')}
							onclick={() => (historyOpen = true)}
						>
							<svg viewBox="0 0 24 24" aria-hidden="true">
								<circle cx="12" cy="12" r="9" />
								<path d="M12 7v5l3 2" />
							</svg>
							<span>{t('HISTORIQUE')}</span>
						</button>
						{#if drawerCount || (vital && bio.leads.length)}
							<button
								type="button"
								class="bio-toggle"
								aria-expanded={bioOpen}
								aria-controls="{uid}-bio"
								aria-label={bioOpen
									? vital
										? t('Replier le biomoniteur')
										: t('Replier les incidents')
									: vital
										? t('Déplier le biomoniteur')
										: t('Déplier les incidents')}
								title={bioOpen ? t('Replier') : t('Déplier')}
								onclick={toggleBio}>{bioOpen ? '▴' : '▾'}</button
							>
						{/if}
					</div>
				</div>
				<div id="{uid}-bio">
					{#if bioOpen}
						<div
							class="bio-deep"
							class:with-incidents={drawerOpen}
							transition:slide={{ duration: animated ? 300 : 0 }}
						>
							{#if vital && bio.leads.length}
								<div class="bio-leads font-mono" style="--rows:{bio.leads.length}">
									<ul>
										{#each bio.leads as lead (lead.name)}
											<li class={lead.state}>
												<i aria-hidden="true"></i><span class="cw-clip" use:autoScroll={lead.name}
													><span>{lead.name}</span></span
												>
											</li>
										{/each}
									</ul>
									<div class="bio-screen"><Biotrace leads={bio.leads} /></div>
									<ul>
										{#each bio.leads as lead (lead.name)}
											<li class={lead.state}>
												{lead.state === 'down'
													? t('À PLAT')
													: lead.bpm === null
														? '—'
														: `${lead.bpm} bpm`}
											</li>
										{/each}
									</ul>
									{#if bio.more}<small class="bio-more">{t('+{n} au calme', { n: bio.more })}</small
										>{/if}
								</div>
							{/if}
							{#if drawerOpen}
								<section class="incidents" aria-label={t('Incidents')} aria-live="polite">
									{#each loose.filter((alert) => alert.fixed) as alert (alert.id)}{@render lone(
											alert
										)}{/each}
									{#each incidents as incident (incident.root.name)}
										{@const touched = touchedOf(incident)}
										{@const cards = cardsHit(incident)}
										{@const muted = mutedOf(incident)}
										{@const since = alertOf(incident)?.since}
										{@const reasonLine = [
											incident.root.reason,
											since ? t('depuis {elapsed}', { elapsed: elapsedLabel(now - since) }) : '',
											touched.length
												? t({ one: '{n} touché', other: '{n} touchés' }, { n: touched.length })
												: ''
										]
											.filter(Boolean)
											.join(' · ')}
										<div class="incident">
											<div class="incident-row">
												<div class="chain">
													{#each incident.path as step, s (s)}
														<div class="knot">
															<small class="font-mono">{KINDS[step.kind]}</small><span
																>{step.name}</span
															>
														</div>
														<span class="link" aria-hidden="true"></span>
													{/each}
													<div class="knot root" class:beat={animated}>
														<small class="font-mono"
															>{t('EN CAUSE')} · {KINDS[incident.root.kind]}</small
														>
														<span class="root-line">
															{incident.root.name}{#if reasonLine}<em class="root-why font-mono">
																	· {reasonLine}</em
																>{/if}
														</span>
													</div>
													{#if touched.length}
														<span class="link hot" aria-hidden="true"></span>
														<div class="knot hits">
															<div class="hit-g">
																<small class="font-mono">{t('IMPACTÉS')}</small>
																{#each touched.slice(0, SHOWN_TOUCHED) as item (item.kind + item.name)}
																	<span class="hit font-mono" class:down={item.down}
																		>{item.down ? '✕ ' : ''}{item.name}</span
																	>
																{/each}
																{#if touched.length > SHOWN_TOUCHED}
																	<span class="hit font-mono"
																		>+{touched.length - SHOWN_TOUCHED}</span
																	>
																{/if}
															</div>
															{#if cards.length}
																<div class="hit-g">
																	<small class="font-mono">{t('CARTES TOUCHÉES')}</small>
																	{#each cards as slot (slot.key)}
																		<button
																			type="button"
																			class="mini"
																			onclick={() => openAll([slot])}>{nameOf(slot).name} ↗</button
																		>
																	{/each}
																</div>
															{/if}
														</div>
													{/if}
												</div>
												<div class="incident-actions">
													{@render seeButton(alertOf(incident))}
													{@render boxButton(boxIdOf(incident))}
													{#if incident.root.name !== TEST_ROOT}
														{@render offButton(
															`${incident.root.kind}:${incident.root.name}`,
															incident.root.name
														)}
													{/if}
													{@render talkButton(alertOf(incident))}
													{#if cards.length > 1}
														<button
															type="button"
															class="incident-action primary font-mono"
															onclick={() => openAll(cards)}
															>{t('OUVRIR LES CARTES TOUCHÉES')}</button
														>
													{/if}
													{#if onmute && incident.root.name !== TEST_ROOT}
														<CardMenu
															id="{uid}-mute-{incident.root.name}"
															label={muted ? `${t('SOURDINE')} · ${muteEnd(muted)}` : t('SOURDINE')}
															title={t(
																'Met en sourdine cette panne et les services qu’elle impacte (ni bandeau, ni notification)'
															)}
															onopen={() => (muteProblem = '')}
														>
															{#each MUTE_DURATIONS as [label, choice] (label)}
																<button
																	type="button"
																	class="cw-card-action text-left"
																	onclick={(event) =>
																		mute(event, alertIdOf(incident), muteUntil(choice))}
																	>{label}</button
																>
															{/each}
															{#if muted}
																<button
																	type="button"
																	class="cw-card-action text-left"
																	onclick={(event) => mute(event, alertIdOf(incident), null)}
																	>{t('RÉACTIVER')}</button
																>
															{/if}
															{#if muteProblem}<p class="m-0 font-mono text-micro">
																	{muteProblem}
																</p>{/if}
														</CardMenu>
													{/if}
												</div>
											</div>
										</div>
									{/each}
									{#each loose.filter((alert) => !alert.fixed) as alert (alert.id)}{@render lone(
											alert
										)}{/each}
								</section>
							{/if}
						</div>
					{/if}
				</div>
			</div>
		</section>

		<div class="deck">
			<nav class="tabs" aria-label={t('Vues')}>
				{#each tabs as tab (tab.id)}
					<button
						type="button"
						class="tab"
						aria-current={scene === tab.id ? 'page' : undefined}
						onclick={() => {
							if (scene !== tab.id) playUi('tab');
							scene = tab.id;
						}}
						>{tab.label}{#if tab.badge}<span class="bd font-mono {tab.badge.level}"
								>{tab.badge.text}</span
							>{/if}</button
					>
				{/each}
				{#if open.length && wide}
					<span class="tsep" aria-hidden="true"></span>
					<button
						type="button"
						class="tab cardtab"
						aria-current={scene === 'cards' ? 'page' : undefined}
						onclick={() => (scene = 'cards')}
						>◆ {t('CARTES')}<span class="bd font-mono">{open.length}</span></button
					>
					<button
						type="button"
						class="tab-x font-mono"
						onclick={closeAll}
						aria-label={t('Fermer toutes les cartes et revenir à Services (Échap)')}
						>✕<small>{t('ÉCHAP')}</small></button
					>
				{/if}
				<span class="tabs-end">
					<!-- Sans dock, ses messages (enregistrement refusé, carte refermée) passent ici. -->
					{#if message && !docking}<span class="message" role="alert">{message}</span>{/if}
					<button
						bind:this={optionsBtn}
						type="button"
						class="page-gear"
						popovertarget="{uid}-tabs"
						title={t('Options de la page')}
						aria-label={t('Options de la page')}
					>
						<svg viewBox="0 0 24 24" aria-hidden="true">
							<circle cx="12" cy="12" r="3" />
							<path
								d="M12 2.5l1.6 2.6 3-.8.8 3 2.6 1.6-1.4 2.7 1.4 2.7-2.6 1.6-.8 3-3-.8L12 21.5l-1.6-2.6-3 .8-.8-3-2.6-1.6 1.4-2.7-1.4-2.7 2.6-1.6.8-3 3 .8z"
							/>
						</svg>
					</button>
					<div
						bind:this={optionsMenu}
						id="{uid}-tabs"
						popover
						role="dialog"
						class="cw-panel cw-menu cw-settings pouls-options"
						aria-label={t('Options de la page')}
						onbeforetoggle={placeOptions}
						ontoggle={placeOptions}
					>
						<div class="panel-head flex items-center justify-between gap-3">
							<h2 class="cw-tag">{t('OPTIONS')}</h2>
							<button
								type="button"
								class="close font-mono text-data"
								popovertarget="{uid}-tabs"
								popovertargetaction="hide">{t('FERMER')}</button
							>
						</div>
						<div class="pouls-body">
							<div class="group">
								<h3 class="group-title">{t('AFFICHAGE')}</h3>
								<label class="setting">
									<span class="what">
										<span class="name">{t('Biomoniteur')}</span>
										<span class="hint"
											>{t(
												'Affiche le pouls en haut de la scène. Désactivé, il devient une ligne d’état.'
											)}</span
										>
									</span>
									<input
										type="checkbox"
										class="sr-only"
										checked={vital}
										onchange={(event) => showBio(event.currentTarget.checked)}
									/>
									<span class="switch" aria-hidden="true"></span>
								</label>
								<label class="setting last">
									<span class="what">
										<span class="name">{t('Dock des sondes')}</span>
										<span class="hint"
											>{t('Colonne de gauche. Masqué, la scène prend toute la largeur.')}</span
										>
									</span>
									<input
										type="checkbox"
										class="sr-only"
										checked={docking}
										onchange={(event) => setDock(event.currentTarget.checked)}
									/>
									<span class="switch" aria-hidden="true"></span>
								</label>
							</div>

							{#if views.length || homeChoices.length}
								<div class="group">
									<h3 class="group-title">{t('SCÈNE')}</h3>
									{#if views.length}
										<div class="setting" class:last={!homeChoices.length}>
											<span class="what">
												<span class="name">{t('Onglets')}</span>
												<span class="hint">{tabsShownCount}/{views.length}</span>
											</span>
											<div class="segments" role="group" aria-label={t('ONGLETS')}>
												{#each views as label (label.slot.key)}
													<label class="segment">
														<input
															type="checkbox"
															class="sr-only"
															checked={!hiding.includes(label.slot.key)}
															onchange={(event) =>
																showLabel(label.slot.key, event.currentTarget.checked)}
														/>
														<span class="font-mono"
															>{label.twin ? `${label.title} ${label.source}` : label.title}</span
														>
													</label>
												{/each}
											</div>
										</div>
									{/if}
									{#if homeChoices.length}
										<div class="setting last">
											<span class="what">
												<span class="name">{t('Accueil')}</span>
												<span class="hint">{rail.length}/{homeChoices.length}</span>
											</span>
											<div class="segments" role="group" aria-label={t('ACCUEIL')}>
												{#each homeChoices as choice (choice.key)}
													<label class="segment">
														<input
															type="checkbox"
															class="sr-only"
															checked={!choice.type && !hiding.includes(choice.key)}
															onchange={(event) => showHome(choice, event.currentTarget.checked)}
														/>
														<span class="font-mono">{choice.title}</span>
													</label>
												{/each}
											</div>
										</div>
									{/if}
								</div>
							{/if}

							{#if dockChoices.length}
								<div class="group">
									<h3 class="group-title pouls-group-head">
										<span
											>{t('SONDES DU DOCK')}
											<span class="pouls-count">· {dockShownCount}/{dockChoices.length}</span></span
										>
										{#if docking}
											<span class="pouls-bulk font-mono">
												<button
													type="button"
													class:active={dockShownCount === dockChoices.length}
													onclick={() => setAllProbes(true)}>{t('Tout')}</button
												>
												<span aria-hidden="true">/</span>
												<button
													type="button"
													class:active={dockShownCount === 0}
													onclick={() => setAllProbes(false)}>{t('Alerte seule')}</button
												>
											</span>
										{/if}
									</h3>
									{#if docking}
										<div class="setting stack last">
											<span class="hint">{t('Décochée : affichée en alerte uniquement.')}</span>
											{#if singleProbes.length}
												<div class="seg-grid" role="group" aria-label={t('SONDES DU DOCK')}>
													{#each singleProbes as label (label.slot.key)}
														<label class="segment" title={label.title}>
															<input
																type="checkbox"
																class="sr-only"
																checked={!hiding.includes(label.slot.key)}
																onchange={(event) =>
																	showLabel(label.slot.key, event.currentTarget.checked)}
															/>
															<span class="font-mono">{label.title}</span>
														</label>
													{/each}
												</div>
											{/if}
											{#each twinProbeGroups as [title, groupLabels] (title)}
												<div class="pouls-twin">
													<span class="pouls-twin-label font-mono">{title}</span>
													<div class="segments" role="group" aria-label={title}>
														{#each groupLabels as label (label.slot.key)}
															<label class="segment">
																<input
																	type="checkbox"
																	class="sr-only"
																	checked={!hiding.includes(label.slot.key)}
																	onchange={(event) =>
																		showLabel(label.slot.key, event.currentTarget.checked)}
																/>
																<span class="font-mono">{label.source}</span>
															</label>
														{/each}
													</div>
												</div>
											{/each}
										</div>
									{:else}
										<p class="pouls-muted font-mono">
											{t(
												'Dock masqué — active « Dock des sondes » ci-dessus pour choisir ses capteurs.'
											)}
										</p>
									{/if}
								</div>
							{/if}
						</div>
						<p class="pouls-foot m-0 font-mono text-micro text-label">
							{t('Enregistré immédiatement dans le YAML.')}
						</p>
					</div>
				</span>
			</nav>

			<div class="content">
				{#if scene === 'cards'}
					<div
						class="scene-grid"
						class:stacked={!useGrid}
						bind:this={grid}
						style={layout
							? `grid-template-columns:repeat(${layout.columns}, minmax(0, 1fr));grid-template-rows:repeat(${layout.rows}, minmax(0, 1fr))`
							: undefined}
					>
						{#each wide ? openSlots.filter((slot) => !layout || placeOf(slot.key)) : [] as slot (slot.key)}
							{@render openCard(slot, layout ? cellStyle(slot.key) : sizeOf(slot.type))}
						{/each}
					</div>
				{:else if viewSlot}
					<div class="scene-cell view-cell" style={wide ? '' : heightOf(viewSlot.type)}>
						<div class="scene-card">
							<BarePanel>{@render card(viewSlot)}</BarePanel>
						</div>
					</div>
				{:else}
					<div class="home" class:solo={!rail.length || !servicesLabel}>
						{#if servicesLabel}
							{@const slot = servicesLabel.slot}
							<div class="scene-cell" style={wide ? '' : heightOf('services')}>
								<div class="scene-card">
									<BarePanel>
										{@render card({ ...slot, options: { ...slot.options, airy: true } })}
									</BarePanel>
								</div>
							</div>
						{/if}
						{#if rail.length}
							<div class="rail" style="--n:{rail.length}">
								{#each rail as label (label.slot.key)}
									<div class="scene-cell" style={wide ? '' : heightOf(label.slot.type)}>
										<div class="scene-card">{@render card(label.slot)}</div>
									</div>
								{/each}
							</div>
						{/if}
					</div>
				{/if}
			</div>
		</div>
	</div>

	{#if hud}
		{@const { label } = hud}
		<div
			class="hud {levelOf(label)}"
			role="tooltip"
			bind:this={hudBox}
			style="left:{hud.x}px;top:{hud.y}px"
		>
			<div class="hud-head">
				<span>{label.title}</span><small class="font-mono">{label.source}</small>
			</div>
			{#if label.summary.text}<div class="hud-text font-mono">{label.summary.text}</div>{/if}
			<div class="hud-state font-mono">{WORDS[levelOf(label)]}</div>
		</div>
	{/if}
</div>

{#if historyOpen}<HistoryDialog onclose={() => (historyOpen = false)} />{/if}
{#if boxOpen}<BlackBox id={boxOpen} onclose={() => (boxOpen = '')} />{/if}

<style>
	/* Le dock à gauche, la scène à droite ; le dock ne défile pas, il s'élargit (voir `fit`). */
	.labels {
		--off: #ddd8cd;
		--down-text: #ff5a5a;
		--calm: color-mix(in srgb, var(--color-green) 48%, #1b1b1b);
		--neutral: color-mix(in srgb, var(--sec) 62%, #1b1b1b);
		display: grid;
		grid-template-columns: minmax(15rem, var(--dock, 28%)) minmax(0, 1fr);
		gap: 1.25rem;
		height: 100%;
		min-height: 0;
	}
	/* Dock retiré (roue crantée) : la scène prend toute la largeur ; les alertes restent au biomoniteur. */
	.labels.dockless {
		grid-template-columns: minmax(0, 1fr);
	}
	.labels.dockless .dock {
		display: none;
	}
	.dock {
		position: relative;
		min-height: 0;
		overflow-y: auto;
		display: grid;
		gap: 0.75rem;
		align-content: start;
		padding-left: 0.875rem;
	}
	/* Le bus le long du dock, d'où partent les socles. */
	.dock::before {
		content: '';
		position: absolute;
		left: 4px;
		top: 3.5rem;
		bottom: 0.5rem;
		width: 1px;
		background: linear-gradient(
			to bottom,
			color-mix(in srgb, var(--acc) 45%, transparent),
			color-mix(in srgb, var(--acc) 8%, transparent)
		);
	}
	/* `--pad-dock` / `--pad-scene` (voir `fit`) : la première boîte du dock et les onglets partent à la même hauteur. */
	.dock-tools {
		display: flex;
		align-items: center;
		align-content: start;
		gap: 0.6rem;
		flex-wrap: wrap;
		width: fit-content;
		padding: 0.25rem 0.5rem;
		background: var(--card-bg, #000);
		backdrop-filter: var(--card-blur, none);
		box-shadow: inset 0 0 0 1px var(--color-line-soft);
		margin-bottom: var(--pad-dock, 0px);
	}
	.seg {
		display: inline-flex;
		border: 1px solid var(--color-line);
	}
	.seg button {
		min-height: var(--hit);
		padding: 0 0.75rem;
		font-size: var(--text-micro);
		letter-spacing: 0.08em;
		color: var(--color-label);
	}
	.seg button + button {
		border-left: 1px solid var(--color-line);
	}
	.seg button[aria-pressed='true'] {
		color: #fff;
		background: rgb(255 255 255 / 0.08);
		box-shadow: inset 0 -2px 0 var(--acc);
		font-weight: 700;
	}
	.message {
		color: var(--color-warn);
		font-size: 0.8rem;
	}
	.quiet {
		margin: 0;
		font-size: 0.75rem;
		color: var(--color-label);
	}

	/* Une section du dock (À SURVEILLER, NOMINAL) : son titre, un filet, son décompte. */
	.sec {
		display: grid;
		gap: 0.5rem;
	}
	.sec-h {
		position: relative;
		display: flex;
		align-items: center;
		gap: 0.625rem;
		margin: 0;
		padding: 0.25rem 0.5rem;
		background: var(--card-bg, #000);
		backdrop-filter: var(--card-blur, none);
		box-shadow: inset 0 0 0 1px var(--color-line-soft);
		font: 700 0.875rem/1 var(--font-display);
		letter-spacing: 0.14em;
		color: var(--color-label);
	}
	.sec.watch .sec-h > span:first-child {
		color: #fff;
	}
	/* L'attache de chaque socle sur le bus : un via (anneau et cœur allumé) et un bout de piste jusqu'au socle. */
	.sec-h::before,
	.so-h::before,
	.socle.one::before {
		--pad: var(--acc);
		content: '';
		position: absolute;
		left: -14px;
		top: 50%;
		width: 14px;
		height: 10px;
		translate: 0 -50%;
		background:
			radial-gradient(circle at 4.5px 50%, var(--pad) 0 1.5px, transparent 2px),
			radial-gradient(circle at 4.5px 50%, #000 0 2.6px, var(--pad) 3px 3.9px, transparent 4.4px),
			linear-gradient(color-mix(in srgb, var(--pad) 70%, transparent) 0 0) 9px 50% / 5px 1px
				no-repeat;
		filter: drop-shadow(0 0 3px color-mix(in srgb, var(--pad) 70%, transparent));
	}
	.sec.watch .sec-h::before {
		--pad: var(--color-warn);
	}
	.rule {
		flex: 1;
		height: 1px;
		background: var(--color-line);
	}
	.flow {
		display: block;
	}

	.led {
		flex: none;
		width: var(--dot-size, max(0.625rem, 10px));
		height: var(--dot-size, max(0.625rem, 10px));
		border-radius: 50%;
		background: var(--color-green);
		opacity: 0.38;
	}
	.led.warn {
		border-radius: 0;
		background: var(--color-warn);
		opacity: 1;
		clip-path: polygon(50% 6%, 98% 92%, 2% 92%);
	}
	.led.down {
		border-radius: 0;
		background: var(--color-red);
		opacity: 1;
		clip-path: polygon(
			18% 0,
			50% 32%,
			82% 0,
			100% 18%,
			68% 50%,
			100% 82%,
			82% 100%,
			50% 68%,
			18% 100%,
			0 82%,
			32% 50%,
			0 18%
		);
	}
	.animated .led.down {
		animation: blink 1.4s steps(1) infinite;
	}
	.eq {
		display: flex;
		align-items: flex-end;
		gap: 2px;
		width: 10px;
		height: 12px;
	}
	.eq i {
		flex: 1;
		height: 60%;
		background: var(--sec);
	}
	.animated .eq i {
		animation: eq 0.9s steps(4) infinite alternate;
	}
	.animated .eq i:nth-child(2) {
		animation-delay: -0.3s;
	}
	.animated .eq i:nth-child(3) {
		animation-delay: -0.6s;
	}
	@keyframes blink {
		0%,
		70% {
			opacity: 1;
		}
		80% {
			opacity: 0.25;
		}
	}
	@keyframes eq {
		from {
			height: 25%;
		}
		to {
			height: 100%;
		}
	}

	.tally {
		margin-left: auto;
		display: flex;
		gap: 0.625rem;
		font-size: 0.75rem;
		font-weight: 500;
		letter-spacing: 0;
		white-space: nowrap;
	}
	.tally .ok {
		color: color-mix(in srgb, var(--color-green) 70%, #666);
	}
	.tally .live {
		color: var(--sec);
	}
	.tally .warn {
		color: var(--color-warn);
	}
	.tally .down {
		color: var(--down-text);
	}
	.badge {
		padding: 0.25rem 0.375rem;
		font-size: 0.66rem;
		line-height: 1;
		letter-spacing: 0.08em;
		color: var(--color-label);
		box-shadow: inset 0 0 0 1px var(--color-line);
		white-space: nowrap;
	}
	.host {
		font: 700 1.06rem/1 var(--font-display);
		letter-spacing: 0.07em;
		color: #fff;
		white-space: nowrap;
	}

	/* Un socle : une machine ou une famille, coin coupé, liseré d'accent en haut. */
	.socle {
		position: relative;
		display: block;
		margin: 0 0 0.625rem;
		break-inside: avoid;
		background: var(--card-bg, #000);
		backdrop-filter: var(--card-blur, none);
		clip-path: polygon(0 0, calc(100% - 10px) 0, 100% 10px, 100% 100%, 0 100%);
		box-shadow:
			inset 0 1px 0 color-mix(in srgb, var(--acc) 50%, transparent),
			inset 0 0 0 1px var(--color-line-soft);
	}
	.flow > .socle:last-child {
		margin-bottom: 0;
	}
	.so-h {
		position: relative;
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.5rem;
		padding: 0.625rem 0.75rem 0;
	}
	.so-b {
		display: grid;
		padding: 0 0.125rem 0.125rem;
	}
	/* Les bandeaux d'À SURVEILLER gardent un fond : un fond d'écran chargé ne passe pas sous leur texte. */
	.sec > .so-b {
		padding: 0;
		background: var(--card-bg, #000);
		backdrop-filter: var(--card-blur, none);
	}
	.socle.one {
		display: grid;
		grid-template-columns: auto auto minmax(0, 1fr);
		align-items: center;
		column-gap: 0.625rem;
		padding: 0 0.375rem 0 0.75rem;
	}
	/* NOMINAL : plus discret encore (sans le liseré d'accent ni le coin coupé). Le fond suit celui des cartes. */
	.socle.quiet {
		clip-path: none;
		background: var(--card-bg, #000);
		box-shadow: inset 0 0 0 1px var(--color-line-soft);
	}
	.socle.quiet .host {
		font-size: 0.94rem;
		color: var(--color-bright);
	}
	.dock:global([data-fit~='two']) .flow {
		column-count: 2;
		column-gap: 0.625rem;
	}
	.dock:global([data-fit~='two']) .sec > .so-b {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		column-gap: 3px;
	}
	.dock:global([data-fit~='terse']) .ban .why {
		display: none;
	}
	/* Une demi-colonne est trop étroite pour un socle sur une ligne. */
	.dock:global([data-fit~='two']) .socle.one {
		display: block;
		padding: 0.625rem 0.75rem 0.125rem;
	}
	.dock:global([data-fit~='two']) .so-h::before,
	.dock:global([data-fit~='two']) .socle.one::before {
		display: none;
	}

	.nm {
		font: 600 1rem/1.15 var(--font-display);
		letter-spacing: 0.03em;
		color: var(--off);
		overflow-wrap: anywhere;
	}
	.v {
		font-size: 0.875rem;
		line-height: 1.2;
		color: #fff;
		text-align: right;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	/* Jauges en segments : pas fixe calé sur des pixels entiers (`--dppx`), comme `.cw-seg`. */
	.g {
		--g-on: 4px;
		--g-step: 6px;
		--g-color: var(--calm);
		position: relative;
		display: block;
		height: 6px;
		min-width: 36px;
		background: repeating-linear-gradient(
			90deg,
			#232327 0 var(--g-on),
			transparent var(--g-on) var(--g-step)
		);
	}
	@supports (width: round(1px, 1px)) {
		.g {
			--g-on: round(4px, calc(1px / var(--dppx, 1)));
			--g-step: round(6px, calc(1px / var(--dppx, 1)));
		}
	}
	.g i {
		position: absolute;
		inset: 0 auto 0 0;
		background: repeating-linear-gradient(
			90deg,
			var(--g-color) 0 var(--g-on),
			transparent var(--g-on) var(--g-step)
		);
	}
	.g.calm {
		--g-color: var(--calm);
	}
	.g.neutral {
		--g-color: var(--neutral);
	}
	.g.warn {
		--g-color: var(--color-warn);
	}
	.g.down {
		--g-color: var(--color-red);
	}

	/* Un bandeau : toute la largeur, teinté ; nom, jauge et valeur, puis la cause en clair. */
	.ban,
	.inc-h {
		display: grid;
		grid-template-columns: 10px minmax(0, max-content) minmax(16px, 1fr) minmax(0, max-content);
		align-items: center;
		gap: 0.2rem 0.75rem;
		width: 100%;
		min-height: 3.25rem;
		padding: 0.5rem 0.625rem;
		text-align: left;
	}
	.ban {
		margin-bottom: 3px;
		background: linear-gradient(90deg, rgb(255 159 28 / 0.16), transparent 85%);
		box-shadow: inset 2px 0 0 var(--color-warn);
	}
	.ban.down {
		background: linear-gradient(90deg, rgb(255 26 26 / 0.2), transparent 85%);
		box-shadow: inset 2px 0 0 var(--color-red);
	}
	.ban.live {
		background: linear-gradient(90deg, rgb(58 214 224 / 0.13), transparent 85%);
		box-shadow: inset 2px 0 0 var(--sec);
	}
	.ban[aria-expanded='true'] {
		outline: 1px solid var(--acc);
		outline-offset: -1px;
	}
	.ban .led,
	.ban .eq {
		justify-self: center;
	}
	.bn {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.125rem 0.625rem;
		min-width: 0;
	}
	.ban > .g {
		justify-self: end;
		width: 100%;
		max-width: 7.5rem;
	}
	.ban .nm {
		color: var(--color-warn);
	}
	.ban.down .nm,
	.inc-h .nm {
		color: var(--down-text);
	}
	.ban.live .nm {
		color: var(--sec);
	}
	.where {
		font-size: 0.66rem;
		letter-spacing: 0.08em;
		color: var(--color-label);
	}
	.why {
		grid-column: 2 / -1;
		font-size: 0.78rem;
		line-height: 1.35;
		color: var(--color-bright);
	}
	.ban:hover,
	.inc-h:hover,
	.frag:hover {
		background-color: rgb(255 255 255 / 0.04);
	}

	/* Une panne repliée : la racine parle pour les sondes qu'elle fait tomber. */
	.inc {
		display: grid;
		margin-bottom: 3px;
		background: linear-gradient(90deg, rgb(255 26 26 / 0.14), transparent 90%);
		box-shadow: inset 2px 0 0 var(--color-red);
	}
	.inc-h .nm {
		text-transform: uppercase;
		letter-spacing: 0.06em;
	}
	.inc-f {
		padding: 0 0 2px 1.5rem;
		border-top: 1px solid rgb(255 26 26 / 0.14);
	}
	.inc-f .fn {
		color: var(--color-bright);
	}
	.inc-f .fv {
		color: var(--down-text);
	}
	.inc-compact {
		display: flex;
		align-items: center;
		gap: 0.55rem;
		width: 100%;
		min-height: var(--hit);
		padding: 0 0.625rem;
		margin-bottom: 3px;
		background: linear-gradient(90deg, rgb(255 26 26 / 0.16), transparent 90%);
		box-shadow: inset 2px 0 0 var(--color-red);
		color: var(--down-text);
		font-size: 0.78rem;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		text-align: left;
	}
	.inc-compact:hover {
		background-color: rgb(255 255 255 / 0.05);
	}
	.inc-compact-name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	/* Le résumé : les sondes au calme d'un socle en une phrase, chacune cliquable, sa jauge soulignée. */
	.frags {
		display: flex;
		flex-wrap: wrap;
		min-width: 0;
	}
	.frag {
		position: relative;
		display: inline-flex;
		align-items: baseline;
		gap: 0.45rem;
		min-height: var(--hit);
		padding: 0.95rem 0.5rem 0;
		text-align: left;
	}
	.frag[aria-expanded='true'] {
		background: color-mix(in srgb, var(--acc) 9%, transparent);
		box-shadow: inset 2px 0 0 var(--acc);
	}
	.frag.loading {
		opacity: 0.55;
	}
	.fn {
		font: 600 0.94rem/1 var(--font-display);
		letter-spacing: 0.03em;
		color: color-mix(in srgb, var(--off) 82%, #000);
	}
	.fn small {
		margin-left: 0.3rem;
		font-size: 0.62rem;
		letter-spacing: 0.06em;
		color: var(--acc);
	}
	.frag:hover .fn,
	.frag[aria-expanded='true'] .fn {
		color: #fff;
	}
	.fv {
		position: relative;
		display: inline-block;
		font-size: 0.82rem;
		line-height: 1;
		color: var(--color-bright);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.ug {
		position: absolute;
		left: 0;
		right: 0;
		bottom: -8px;
		display: grid;
	}
	.ug .g {
		height: 3px;
		min-width: 0;
	}

	/* La scène : biomoniteur, onglets, puis la vue choisie. */
	.scene {
		min-width: 0;
		min-height: 0;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
	/*
	 * Le biomoniteur : une plaque, son liseré à la couleur de l'état. Replié : l'état, le pouls, trois signes ;
	 * déplié : un tracé par machine, et le tiroir d'incident à côté.
	 */
	.bio {
		--live: var(--color-green);
		--plate-cut: polygon(
			var(--cut) 0,
			100% 0,
			100% calc(100% - var(--cut)),
			calc(100% - var(--cut)) 100%,
			0 100%,
			0 var(--cut)
		);
		margin-bottom: var(--pad-scene, 0px);
		padding: 1px;
		background: color-mix(in srgb, var(--live) 50%, #222);
		clip-path: var(--plate-cut);
	}
	.bio.warn {
		--live: var(--color-warn);
	}
	.bio.down {
		--live: var(--color-red);
	}
	.bio-plate {
		padding: 0.6rem 0.9rem;
		background: linear-gradient(170deg, #15181a, #08090a 70%);
		clip-path: var(--plate-cut);
	}
	.bio-head {
		display: grid;
		grid-template-columns: auto minmax(0, max-content) minmax(9rem, 1fr) auto auto;
		align-items: center;
		gap: 0.9rem;
	}
	.bio.open .bio-say {
		grid-column: 2 / span 2;
	}
	.bio-led {
		width: var(--dot-size, max(0.625rem, 10px));
		height: var(--dot-size, max(0.625rem, 10px));
		border-radius: 50%;
		background: var(--live);
		box-shadow: 0 0 0.55rem var(--live);
	}
	.bio.warn .bio-led {
		border-radius: 0;
		clip-path: polygon(50% 6%, 98% 92%, 2% 92%);
	}
	.bio.down .bio-led {
		border-radius: 0;
		clip-path: polygon(
			18% 0,
			50% 32%,
			82% 0,
			100% 18%,
			68% 50%,
			100% 82%,
			82% 100%,
			50% 68%,
			18% 100%,
			0 82%,
			32% 50%,
			0 18%
		);
	}
	.animated .bio.down .bio-led {
		animation: bio-blink 1s steps(2, jump-none) infinite;
	}
	@keyframes bio-blink {
		to {
			opacity: 0.2;
		}
	}
	.bio-say {
		display: grid;
		gap: 0.2rem;
		min-width: 0;
	}
	.bio-name,
	.bio-vitals dt {
		font-size: var(--text-micro);
		line-height: 1.1;
		letter-spacing: 0.08em;
		color: var(--color-label);
	}
	.zen-title {
		margin: 0;
	}
	.zen-title strong {
		font: 700 1.75rem/1 var(--font-display);
		letter-spacing: 0.06em;
		color: var(--live);
	}
	.zen-lines {
		display: grid;
		gap: 0.2rem;
	}
	/* Les noms prennent la couleur de la gravité. */
	.zen-line {
		margin: 0;
		font: 600 1rem/1.15 var(--font-display);
		letter-spacing: 0.04em;
		color: var(--color-ink);
	}
	.zen-line strong {
		font-weight: inherit;
		color: var(--color-bright);
	}
	.zen-line.warn strong {
		color: var(--color-warn);
	}
	.zen-line.down strong {
		color: var(--down-text);
	}
	/* L'écran encastré : quadrillage et reflet en biais. */
	.bio-screen {
		position: relative;
		height: 3.4rem;
		overflow: hidden;
		background:
			linear-gradient(115deg, rgb(255 255 255 / 0.06), transparent 32%),
			linear-gradient(color-mix(in srgb, var(--live) 9%, transparent) 1px, transparent 1px) 0 0 /
				0.875rem 0.875rem,
			linear-gradient(90deg, color-mix(in srgb, var(--live) 9%, transparent) 1px, transparent 1px) 0
				0 / 0.875rem 0.875rem,
			#020403;
		box-shadow:
			inset 0 0 0 1px #2c2f30,
			inset 0 0 1.4rem color-mix(in srgb, var(--live) 13%, transparent);
	}
	.bio-vitals {
		display: flex;
		gap: 1.25rem;
		margin: 0;
	}
	.bio-vitals dd {
		margin: 0.3rem 0 0;
		font-size: 1.3rem;
		font-weight: 600;
		line-height: 1;
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
		color: var(--color-green);
	}
	.bio-vitals small {
		font-size: var(--text-micro);
		font-weight: 400;
		color: var(--color-label);
	}
	.bio-vitals dd.warn {
		color: var(--color-warn);
	}
	.bio-vitals dd.down {
		color: var(--down-text);
	}
	.bio-actions {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		flex-shrink: 0;
	}
	.bio-history {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		min-height: var(--hit);
		padding: 0 0.65rem;
		font-size: 0.66rem;
		font-weight: 700;
		letter-spacing: 0.1em;
		white-space: nowrap;
		color: var(--color-label);
		box-shadow: inset 0 0 0 1px var(--color-line);
		transition:
			color 0.15s,
			box-shadow 0.15s,
			background 0.15s;
	}
	.bio-history svg {
		width: 0.9rem;
		height: 0.9rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.8;
		stroke-linecap: round;
		stroke-linejoin: round;
		flex-shrink: 0;
	}
	.bio-history:hover,
	.bio-history:focus-visible {
		color: #fff;
		box-shadow: inset 0 0 0 1px var(--live);
	}
	.bio-toggle {
		min-width: var(--hit);
		min-height: var(--hit);
		font-size: 1.3rem;
		line-height: 1;
		color: var(--color-bright);
		box-shadow: inset 0 0 0 1px var(--color-line);
	}
	.bio-toggle:hover {
		color: #fff;
		box-shadow: inset 0 0 0 1px var(--live);
	}
	.bio-deep {
		display: grid;
		gap: 1rem;
		padding-top: 0.75rem;
	}
	/* Sans biomoniteur : une ligne d'état sans plaque, et le tiroir d'incident dans son panneau rouge. */
	.bio.plain,
	.bio.plain .bio-plate {
		padding: 0;
		background: none;
		clip-path: none;
	}
	.bio.plain .bio-head {
		display: flex;
	}
	.bio.plain .bio-say {
		display: flex;
		flex: 1;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.4rem 1.4rem;
	}
	.bio.plain .zen-title {
		font: 700 1.3rem/1 var(--font-display);
		letter-spacing: 0.08em;
		color: var(--color-label);
	}
	.bio.plain .zen-title strong {
		font-size: 2.2rem;
	}
	.bio.plain .incidents {
		padding: 0.75rem 1rem 0.875rem;
		background: linear-gradient(180deg, rgb(48 4 4 / 0.92), rgb(14 4 4 / 0.94));
		clip-path: polygon(
			0 0,
			calc(100% - var(--cut)) 0,
			100% var(--cut),
			100% 100%,
			var(--cut) 100%,
			0 calc(100% - var(--cut))
		);
		box-shadow:
			inset 0 0 0 1px rgb(255 26 26 / 0.45),
			inset 0 2px 0 var(--color-red);
	}
	.bio-deep.with-incidents:has(.bio-leads) {
		grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr);
	}
	.bio-leads {
		align-self: start;
		display: grid;
		grid-template-columns: minmax(0, max-content) minmax(6rem, 1fr) auto;
		gap: 0 0.7rem;
	}
	.bio-leads ul {
		display: grid;
		grid-template-rows: repeat(var(--rows), 2rem);
		min-width: 0;
		max-width: 14rem;
		margin: 0;
		padding: 0;
		list-style: none;
		font-size: var(--text-data);
	}
	.bio-leads li {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-width: 0;
		color: var(--color-ink);
		white-space: nowrap;
	}
	.bio-leads li i {
		flex: none;
		width: var(--dot-size, max(0.625rem, 10px));
		height: var(--dot-size, max(0.625rem, 10px));
		border-radius: 50%;
		background: var(--color-green);
	}
	.bio-leads li.warn i {
		border-radius: 0;
		background: var(--color-warn);
		clip-path: polygon(50% 6%, 98% 92%, 2% 92%);
	}
	.bio-leads li.down i {
		border-radius: 0;
		background: var(--color-red);
		clip-path: polygon(
			18% 0,
			50% 32%,
			82% 0,
			100% 18%,
			68% 50%,
			100% 82%,
			82% 100%,
			50% 68%,
			18% 100%,
			0 82%,
			32% 50%,
			0 18%
		);
	}
	.bio-leads li.quiet i {
		background: transparent;
		box-shadow: inset 0 0 0 1.8px var(--color-label);
	}
	.bio-leads .bio-screen {
		height: auto;
	}
	.bio-screen + ul li {
		justify-content: flex-end;
		font-variant-numeric: tabular-nums;
		color: var(--color-green);
	}
	.bio-screen + ul li.warn {
		color: var(--color-warn);
	}
	.bio-screen + ul li.down {
		color: var(--down-text);
	}
	.bio-screen + ul li.quiet {
		color: var(--color-label);
	}
	.bio-more {
		grid-column: 1 / -1;
		padding-top: 0.4rem;
		font-size: var(--text-micro);
		color: var(--color-label);
	}

	/* Onglets collés directement sur le bord supérieur de la carte active (aucune barre séparée au-dessus). */
	.deck {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		gap: 0;
	}
	.tabs {
		--ptab-h: 1.45rem;
		position: relative;
		z-index: 2;
		display: flex;
		align-items: flex-end;
		flex-wrap: wrap;
		gap: 0;
		padding: 0;
		border: 0;
		background: none;
	}
	.tab {
		display: inline-flex;
		align-items: center;
		gap: 0.45rem;
		height: var(--ptab-h);
		margin-left: calc(-1 * var(--ptab-h) + 0.25rem);
		padding: 0 calc(var(--ptab-h) + 0.35rem);
		white-space: nowrap;
		font: 700 0.76rem/1 var(--font-display);
		letter-spacing: 0.11em;
		color: var(--color-label);
		background: rgb(22 24 30 / 0.92);
		clip-path: polygon(0 0, calc(100% - var(--ptab-h)) 0, 100% 100%, var(--ptab-h) 100%);
		transition:
			background 0.12s,
			color 0.12s;
	}
	.tab:first-child {
		margin-left: 0;
		padding-left: 0.7rem;
		clip-path: polygon(0 0, calc(100% - var(--ptab-h)) 0, 100% 100%, 0 100%);
	}
	.tab:hover {
		background: rgb(38 42 52 / 0.96);
		color: #fff;
	}
	.tab[aria-current='page'] {
		position: relative;
		z-index: 1;
		color: #000;
		background: var(--acc-fill);
	}
	.tab[aria-current='page'] .bd {
		color: #000;
		background: rgb(0 0 0 / 0.16);
		border-color: rgb(0 0 0 / 0.25);
	}
	.bd {
		padding: 0.18rem 0.32rem;
		font-size: 0.64rem;
		font-weight: 600;
		line-height: 1;
		letter-spacing: 0.02em;
		color: var(--color-label);
		box-shadow: inset 0 0 0 1px var(--color-line);
	}
	.bd.warn {
		color: var(--color-warn);
		box-shadow: inset 0 0 0 1px rgb(255 159 28 / 0.45);
	}
	.bd.down {
		color: var(--down-text);
		box-shadow: inset 0 0 0 1px rgb(255 26 26 / 0.5);
	}
	/* Au bout de la barre : la roue crantée de la page (cible pleine hauteur, cases de 44 px). */
	.tabs-end {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin-left: auto;
	}
	.page-gear {
		display: grid;
		place-items: center;
		min-width: 2rem;
		min-height: var(--ptab-h);
		border: 0;
		background: transparent;
		color: var(--color-label);
	}
	@media (pointer: coarse) {
		.tabs {
			--ptab-h: 44px;
		}
		.page-gear {
			min-width: var(--hit);
			min-height: var(--hit);
		}
	}
	.page-gear:hover {
		color: #fff;
	}
	.page-gear svg {
		width: var(--icon);
		height: var(--icon);
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linejoin: round;
	}
	/* Panneau d'options POULS : même cadre `cw-settings` que CardGear et AppearancePanel. */
	.pouls-options {
		position: fixed;
		inset: auto;
		width: min(39rem, calc(100vw - 1rem));
		max-height: calc(100dvh - 2rem);
		margin: 0;
		border: 0;
		overflow: visible;
	}
	.pouls-body {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		padding-top: 0.5rem;
		overflow-y: auto;
		min-height: 0;
	}
	.pouls-options :global(.group) {
		gap: 0;
		margin-bottom: 0.35rem;
	}
	.pouls-options :global(.segments) {
		flex-wrap: wrap;
		background: #000;
	}
	.pouls-options :global(.segment) {
		flex: 1 0 auto;
	}
	.pouls-group-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		margin-bottom: 0.15rem;
	}
	.pouls-count {
		color: var(--color-label);
		font-weight: 500;
	}
	.pouls-bulk {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		font-size: 0.66rem;
		font-weight: 500;
		letter-spacing: 0.08em;
		color: var(--color-line);
	}
	.pouls-bulk button {
		padding: 0.15rem 0.3rem;
		border: 0;
		background: transparent;
		color: var(--color-label);
		font: inherit;
		letter-spacing: inherit;
		text-transform: uppercase;
	}
	.pouls-bulk button:hover {
		color: #fff;
	}
	.pouls-bulk button.active {
		color: var(--acc);
		font-weight: 700;
	}
	.pouls-twin {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.4rem 0.75rem;
	}
	.pouls-twin-label {
		font-size: 0.68rem;
		letter-spacing: 0.1em;
		color: var(--color-label);
	}
	.pouls-twin :global(.segments) {
		flex: 1;
	}
	.pouls-muted {
		margin: 0.35rem 0 0;
		padding: 0.65rem 0.8rem;
		border: 1px dashed var(--color-line);
		color: var(--color-label);
		font-size: 0.72rem;
		text-align: center;
	}
	.pouls-foot {
		padding-top: 0.55rem;
		border-top: 1px solid var(--color-line-soft);
	}
	@media (pointer: coarse) {
		.pouls-bulk button {
			min-height: var(--hit);
			padding: 0 0.5rem;
		}
	}
	@media (max-width: 540px) {
		.pouls-options :global(.seg-grid) {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
	.tsep {
		width: 1px;
		margin: 0.625rem 0.375rem;
		background: var(--color-line);
	}
	.cardtab {
		color: var(--acc);
	}
	.tab-x {
		display: flex;
		align-items: center;
		gap: 0.375rem;
		min-width: var(--hit);
		padding: 0 0.625rem;
		font-size: 0.94rem;
		font-weight: 700;
		color: var(--color-label);
		white-space: nowrap;
	}
	.tab-x small {
		font-size: 0.66rem;
		font-weight: 500;
		letter-spacing: 0.1em;
	}
	.tab-x:hover {
		color: #fff;
	}

	.content {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}
	/* L'accueil : Services, et à côté la météo, les notes et les liens. */
	.home {
		flex: 1;
		min-height: 0;
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(16rem, 22%);
		gap: 0.75rem;
	}
	.home.solo {
		grid-template-columns: minmax(0, 1fr);
	}
	.rail {
		min-height: 0;
		display: grid;
		grid-template-rows: repeat(var(--n), minmax(0, 1fr));
		gap: 0.75rem;
	}
	.view-cell {
		flex: 1;
		min-height: 24rem;
	}
	/* Étirée sur la scène, la matrice de Services reste carrée et lisible (comme sur un desk),
	   sans s'écraser ni laisser de vide sous elle. */
	.home :global(.matrix) {
		flex: 0 1 auto;
	}
	.home :global(.cells) {
		flex: 0 1 auto;
		width: 100%;
		aspect-ratio: 1;
		min-height: 4rem;
		max-height: calc(var(--rows) * 2rem);
		max-width: calc(var(--cols) * 2rem);
	}

	/* La grille de `sceneLayout` : chaque carte à sa case, toutes les rangées de même hauteur. */
	.scene-grid {
		flex: 1;
		min-height: 0;
		display: grid;
		gap: 0.75rem;
	}
	.scene-grid.stacked {
		display: flex;
		flex-wrap: wrap;
		align-content: flex-start;
		overflow: auto;
	}
	.scene-cell {
		position: relative;
		display: flex;
		flex-direction: column;
		max-width: 100%;
		min-height: 0;
	}
	.scene-cell.view-cell {
		flex: 1;
		min-height: clamp(24rem, 64vh, 44rem);
	}
	/* Au téléphone, la carte s'ouvre sous sa sonde, sur toute la largeur du socle. */
	.scene-cell.inline {
		flex-basis: 100%;
		width: 100%;
		margin: 0.25rem 0 0.5rem;
	}
	.scene-bar {
		display: flex;
		align-items: center;
		gap: 0.25rem;
		font-size: var(--text-micro);
		color: var(--color-label);
	}
	.scene-name {
		margin-right: auto;
		letter-spacing: 0.1em;
	}
	.scene-bar button {
		min-width: var(--hit);
		min-height: 2rem;
		padding: 0 0.5rem;
		letter-spacing: 0.08em;
		color: var(--color-label);
	}
	@media (pointer: coarse) {
		.scene-bar button {
			min-height: var(--hit);
		}
	}
	.scene-bar button:hover,
	.scene-bar button[aria-pressed='true'] {
		color: var(--acc);
	}
	.scene-card {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}
	.scene-card > :global(.slot) {
		flex: 1;
		min-height: 0;
		container: card / size;
	}
	/* Se brancher : la carte se dévoile de haut en bas, par paliers, sous une ligne de balayage. */
	.animated .scene-cell.jack .scene-card {
		animation: jack-in 340ms steps(9) both;
	}
	.animated .scene-cell.jack::after {
		content: '';
		position: absolute;
		left: 0;
		right: 0;
		height: 2px;
		z-index: 4;
		pointer-events: none;
		background: var(--acc);
		box-shadow: 0 0 14px var(--acc);
		animation: scan 340ms linear forwards;
	}
	@keyframes jack-in {
		from {
			clip-path: inset(0 0 100% 0);
		}
		to {
			clip-path: inset(0 0 0 0);
		}
	}
	@keyframes scan {
		from {
			top: 2rem;
			opacity: 1;
		}
		90% {
			opacity: 1;
		}
		to {
			top: 100%;
			opacity: 0;
		}
	}

	/* Le tiroir d'incident : la chaîne de ce qui porte la panne, puis ce qui tombe avec elle, sur une ligne. */
	.incidents {
		display: grid;
		align-content: start;
		gap: 0.75rem;
		min-width: 0;
	}
	/* À côté des tracés : plusieurs incidents défilent, la scène garde sa place. */
	.bio-leads + .incidents {
		max-height: 20rem;
		padding-left: 1rem;
		border-left: 1px solid #2c2f30;
		overflow-y: auto;
	}
	.incident {
		display: grid;
		gap: 0.75rem;
	}
	.incident-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.6rem 0.9rem;
	}
	.root-line {
		display: inline-flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 0.3rem;
	}
	.root-why {
		font-size: 0.7rem;
		font-style: normal;
		font-weight: 400;
		letter-spacing: 0.02em;
		color: #ffb3b3;
	}
	.incident + .incident {
		padding-top: 0.75rem;
		border-top: 1px solid rgb(255 26 26 / 0.25);
	}
	.incident-head {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		flex-wrap: wrap;
	}
	.tag {
		padding: 0.3rem 0.5rem;
		font-size: 0.75rem;
		font-weight: 700;
		line-height: 1;
		letter-spacing: 0.14em;
		color: #000;
		background: var(--color-red);
	}
	.incident-head h2 {
		margin: 0;
		font: 700 1.375rem/1 var(--font-display);
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: #fff;
	}
	.incident-head .why {
		color: var(--color-bright);
	}
	.incident-actions {
		margin-left: auto;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.25rem;
	}
	/* Même géométrie biseautée que `.cw-card-action` (SOURDINE ▾) pour une barre d'actions homogène. */
	.incident-action {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.35rem;
		min-height: var(--tag-h);
		padding: 0 0.95rem;
		clip-path: polygon(0.5rem 0, 100% 0, calc(100% - 0.5rem) 100%, 0 100%);
		font-size: 0.68rem;
		letter-spacing: 0.12em;
		white-space: nowrap;
		color: var(--color-bright);
		background: rgb(255 255 255 / 0.07);
		transition:
			background 140ms ease,
			color 140ms ease;
	}
	.incident-action svg {
		width: 0.85rem;
		height: 0.85rem;
		flex: none;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
	}
	.incident-action.primary {
		color: #000;
		background: var(--color-red);
		font-weight: 700;
	}
	@media (pointer: coarse) {
		.incident-action {
			min-height: 44px;
			border-block: max(0px, (44px - var(--band)) / 2) solid transparent;

			&,
			&:hover:not(:disabled) {
				background-clip: padding-box;
			}
		}
	}
	.incident-action:hover:not(:disabled) {
		color: #fff;
		background: rgb(255 255 255 / 0.14);
	}
	.incident-action.primary:hover:not(:disabled) {
		background: color-mix(in srgb, var(--color-red) 85%, #fff);
	}
	.incident-action:disabled {
		opacity: 0.5;
		cursor: default;
	}
	.chain {
		display: flex;
		flex-wrap: wrap;
		align-items: stretch;
		row-gap: 0.5rem;
	}
	.knot {
		flex: none;
		display: grid;
		align-content: center;
		gap: 0.25rem;
		padding: 0.55rem 0.8rem;
		background: rgb(0 0 0 / 0.55);
		box-shadow: inset 0 0 0 1px var(--color-line);
		font: 700 1.06rem/1 var(--font-display);
		letter-spacing: 0.06em;
		color: var(--color-bright);
	}
	.knot small {
		font-size: 0.66rem;
		font-weight: 500;
		letter-spacing: 0.1em;
		color: var(--color-label);
	}
	.knot.root {
		color: #fff;
		background: rgb(70 0 0 / 0.65);
		box-shadow:
			inset 0 0 0 1px var(--color-red),
			0 0 22px rgb(255 26 26 / 0.3);
	}
	.knot.root small {
		color: #ff8a8a;
	}
	/* Le maillon en cause bat comme l'électrocardiogramme : un double battement de halo. */
	.knot.root.beat {
		animation: beat 1.4s infinite;
	}
	@keyframes beat {
		0%,
		40%,
		100% {
			box-shadow:
				inset 0 0 0 1px var(--color-red),
				0 0 0.6rem rgb(255 26 26 / 0.3);
		}
		8% {
			box-shadow:
				inset 0 0 0 1px var(--color-red),
				0 0 1.4rem rgb(255 26 26 / 0.85);
		}
		16% {
			box-shadow:
				inset 0 0 0 1px var(--color-red),
				0 0 0.5rem rgb(255 26 26 / 0.3);
		}
		24% {
			box-shadow:
				inset 0 0 0 1px var(--color-red),
				0 0 1.1rem rgb(255 26 26 / 0.7);
		}
	}
	.knot.hits {
		flex: 1 1 14rem;
		min-width: 0;
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: 0.5rem 1.6rem;
		font: inherit;
	}
	.hit-g {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.25rem 0.5rem;
	}
	.hit-g small {
		flex-basis: 100%;
	}
	.hit {
		padding: 0.375rem 0;
		font-size: 0.82rem;
		color: var(--color-ink);
	}
	.hit.down {
		color: #ff8a8a;
	}
	.mini {
		min-height: var(--hit);
		padding: 0 0.7rem;
		font: 600 0.94rem/1 var(--font-display);
		letter-spacing: 0.04em;
		color: var(--off);
		background: rgb(0 0 0 / 0.4);
		box-shadow: inset 0 0 0 1px #4a2a2a;
	}
	.mini:hover {
		color: #fff;
		box-shadow: inset 0 0 0 1px var(--acc);
	}
	.link {
		flex: 0 0 2.1rem;
		position: relative;
		align-self: center;
		height: 2px;
		background: #4a4a4a;
	}
	.link::after {
		content: '';
		position: absolute;
		right: -1px;
		top: -4px;
		border: 5px solid transparent;
		border-left-color: #4a4a4a;
		border-right: 0;
	}
	.link.hot {
		background: var(--color-red);
	}
	.link.hot::after {
		border-left-color: var(--color-red);
	}

	/* La fiche de survol : angles coupés, liseré à la couleur de l'état. */
	.hud {
		position: fixed;
		z-index: 50;
		width: 16rem;
		padding: 0.6rem 0.75rem;
		pointer-events: none;
		display: grid;
		gap: 0.35rem;
		background: rgb(11 11 13 / 0.96);
		border-left: 2px solid var(--acc);
		box-shadow:
			inset 0 1px 0 var(--color-line),
			inset -1px 0 0 var(--color-line),
			inset 0 -1px 0 var(--color-line);
		clip-path: polygon(
			0 0,
			calc(100% - 10px) 0,
			100% 10px,
			100% 100%,
			10px 100%,
			0 calc(100% - 10px)
		);
		transform: translateY(-50%);
	}
	.hud.warn {
		border-left-color: var(--color-warn);
	}
	.hud.down {
		border-left-color: var(--color-red);
	}
	.hud.live {
		border-left-color: var(--sec);
	}
	.hud-head {
		display: flex;
		align-items: baseline;
		gap: 0.5rem;
		font: 700 0.86rem var(--font-display);
		letter-spacing: 0.12em;
		color: #fff;
	}
	.hud-head small {
		margin-left: auto;
		font-size: 0.66rem;
		color: var(--color-label);
	}
	.hud-text {
		font-size: 0.78rem;
		color: var(--color-bright);
	}
	.hud-state {
		font-size: 0.68rem;
		letter-spacing: 0.12em;
		color: var(--color-green);
	}
	.hud.warn .hud-state {
		color: var(--color-warn);
	}
	.hud.down .hud-state {
		color: var(--color-red);
	}
	.hud.live .hud-state {
		color: var(--sec);
	}

	@media (max-width: 760px) {
		.labels {
			grid-template-columns: minmax(0, 1fr);
			height: auto;
		}
		.dock {
			overflow: visible;
		}
		.home {
			grid-template-columns: minmax(0, 1fr);
		}
		.rail {
			grid-template-rows: none;
		}
		/* Le pouls d'abord, avant le dock ; le reste de la scène le suit. */
		.scene {
			display: contents;
		}
		.bio {
			order: -1;
		}
		.bio-head {
			grid-template-columns: auto minmax(0, 1fr) auto;
		}
		.bio.open .bio-say {
			grid-column: 2;
		}
		.bio-actions {
			grid-area: 1 / 3;
		}
		.bio-history span {
			display: none;
		}
		.bio-history {
			padding: 0 0.55rem;
		}
		.bio-head .bio-screen,
		.bio-vitals {
			grid-column: 1 / -1;
		}
		.bio-vitals {
			justify-content: space-between;
		}
		.bio-deep.with-incidents:has(.bio-leads) {
			grid-template-columns: minmax(0, 1fr);
		}
		.bio-leads + .incidents {
			max-height: none;
			padding: 0.75rem 0 0;
			border: 0;
			border-top: 1px solid #2c2f30;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.animated .bio.down .bio-led,
		.knot.root.beat,
		.animated .led.down,
		.animated .eq i,
		.animated .scene-cell.jack .scene-card,
		.animated .scene-cell.jack::after {
			animation: none;
		}
	}
</style>
