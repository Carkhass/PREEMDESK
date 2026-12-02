<script>
	import { cardSource, parseDataKey } from '#lib/config/instances.js';
	import { MUTE_DURATIONS, muteEnd, muteUntil } from '#lib/providers/mute.js';
	import CardMenu from '#lib/ui/CardMenu.svelte';
	import { decode } from '#lib/fx/decode.js';
	import { elapsedLabel } from '#lib/freshness.js';
	import { glitchCard, glitchSection } from '#lib/fx/glitch.js';
	import { SOURCES } from '#lib/sources/index.js';
	import { CARD_SIZES, PLATEAU_CELL_REM } from '#lib/widgets/plateau.js';
	import { sceneLayout } from '#lib/widgets/scene.js';
	import { WIDGETS } from '#lib/widgets/registry.js';
	import { summaryOf } from '#lib/widgets/summary.js';
	import { CARD_CATEGORIES } from '#lib/widgets/types.js';
	import { SHARED_HOST, UNKNOWN_HOST, hostOfCard } from '#lib/widgets/host.js';

	/**
	 * La vue en étiquettes d'un desk : à gauche le dock, les cartes de tous les desks en étiquettes rangées en
	 * socles, qui ne bouge pas ; à droite la scène, où s'ouvrent les cartes cliquées. Rien ne défile dans le
	 * dock : quand la place manque, les puces perdent leur chiffre, se serrent, puis le dock s'élargit.
	 * @type {{
	 *   slots: import('#lib/widgets/layout.js').Slot[],
	 *   group?: string,
	 *   pinned?: string[],
	 *   propsOf: (key: string) => any,
	 *   card: import('svelte').Snippet<[any]>,
	 *   animated: boolean,
	 *   active: boolean,
	 *   onsave?: (labels: { group?: string, pinned?: string[] }) => Promise<string | null>,
	 *   onmute?: (id: string, until: number | null) => Promise<string>,
	 *   test?: boolean,
	 *   critical?: { id: string, title: string, meta?: string, href?: string, service?: string, seen?: boolean, since: number, fixed?: boolean }[],
	 *   onsee?: (ids: string[]) => void,
	 *   now?: number,
	 *   instances?: { name: string, kind: string }[],
	 *   artifacts?: number
	 * }}
	 * `critical` : les incidents critiques de la page (ceux de l'onglet ALERTE, absent de ce desk) ; `onsee` les
	 * dit vus, ce qui arrête les effets de l'alerte. `instances` : les sources déclarées, pour nommer celle d'une
	 * carte qui lit la première de son service.
	 */
	let {
		slots,
		group = 'triage',
		pinned = [],
		propsOf,
		card,
		animated,
		active,
		onsave,
		onmute,
		test = false,
		critical = [],
		onsee,
		now = Date.now(),
		instances = [],
		artifacts = 0
	} = $props();
	const uid = $props.id();

	/** Les cartes ouvertes dans la scène : les gardées au chargement. */
	let open = $state(/** @type {string[]} */ ([]));
	let opened = false;
	$effect(() => {
		if (opened) return;
		opened = true;
		open = pinned.filter((key) => slots.some((slot) => slot.key === key));
	});
	/** Le choix de socles de cette visite, en attendant que le YAML le garde. */
	let chosenGroup = $state(/** @type {string | null} */ (null));
	const grouping = $derived(chosenGroup ?? group);
	let message = $state('');

	/** Le nom d'une étiquette : le titre de la carte, et sa source quand elle en nomme une. */
	/** @param {any} slot */
	function nameOf(slot) {
		const title = (WIDGETS[slot.type]?.meta.title ?? slot.type).toUpperCase();
		const { sources } = parseDataKey(slot.dataKey);
		const source = sources.length
			? sources.join('+')
			: (cardSource({ type: slot.type }, instances) ?? '');
		return { title, source: source.toUpperCase() };
	}

	const labels = $derived(
		slots
			.filter((slot) => WIDGETS[slot.type])
			.map((slot) => ({
				slot,
				...nameOf(slot),
				category: WIDGETS[slot.type].meta.category ?? 'tools',
				summary: summaryOf(slot.type, propsOf(slot.dataKey))
			}))
			// Deux étiquettes du même titre (deux hyperviseurs) : chacune dit sa source.
			.map((label, i, all) => ({
				...label,
				twin: !!label.source && all.some((other) => other !== label && other.title === label.title)
			}))
			// Le test d'alerte des réglages : l'étiquette Services (sinon la première) tombe, pour voir.
			.map((label, i, all) =>
				test && label.slot === (all.find((l) => l.slot.type === 'services') ?? all[0])?.slot
					? { ...label, summary: { level: 'down', text: "Test de l'alerte", short: 'TEST' } }
					: label
			)
	);
	/** @param {{ summary: { level: string } }} label */
	const alarm = (label) => label.summary.level === 'warn' || label.summary.level === 'down';

	/** Les machines qui portent chaque tuile, relevées par la carte Services. */
	const hosts = $derived(propsOf('services')?.data?.hosts ?? {});
	/** Par hôte : une machine par socle, par ordre alphabétique, puis AILLEURS et TRANSVERSAL. */
	function hostSocles() {
		/** @type {Map<string, typeof labels>} */
		const byHost = new Map();
		for (const label of labels) {
			const host = hostOfCard(label.slot, { instances, hosts });
			byHost.set(host, [...(byHost.get(host) ?? []), label]);
		}
		const last = [UNKNOWN_HOST, SHARED_HOST];
		return [...byHost]
			.sort(([a], [b]) => last.indexOf(a) - last.indexOf(b) || a.localeCompare(b))
			.map(([name, items]) => ({ id: `host:${name}`, name, watch: false, items }));
	}

	const socles = $derived.by(() => {
		if (grouping === 'host') return hostSocles();
		const byCategory = CARD_CATEGORIES.map(({ id, label }) => ({
			id,
			name: label,
			watch: false,
			items: labels.filter(
				(item) => item.category === id && (grouping !== 'triage' || !alarm(item))
			)
		}));
		const known = new Set(CARD_CATEGORIES.map(({ id }) => id));
		const others = labels.filter(
			(item) => !known.has(item.category) && (grouping !== 'triage' || !alarm(item))
		);
		if (others.length)
			byCategory.push({ id: 'other', name: 'AUTRES', watch: false, items: others });
		const rest = byCategory.filter((socle) => socle.items.length);
		if (grouping !== 'triage') return rest;
		const watch = labels
			.filter(alarm)
			.sort((a, b) => Number(b.summary.level === 'down') - Number(a.summary.level === 'down'));
		return [{ id: 'watch', name: 'À SURVEILLER', watch: true, items: watch }, ...rest];
	});

	const two = (/** @type {number} */ n) => String(n).padStart(2, '0');

	const openSlots = $derived(
		open.map((key) => slots.find((slot) => slot.key === key)).filter((slot) => slot !== undefined)
	);
	const servicesSlot = $derived(slots.find((slot) => slot.type === 'services'));
	/**
	 * Sous l'état de la scène vide, les cartes en alerte par leur nom, rangées par gravité : critique (`down`),
	 * puis faible priorité (`warn`) ; ou qu'il n'y a rien. Ce que montre le tiroir d'incident est critique aussi.
	 */
	const zenLines = $derived.by(() => {
		/** Le nom, et entre parenthèses la cause que la carte donne (« 7 bloqués »). @param {string} name @param {string} [cause] */
		const said = (name, cause) => (cause ? `${name} (${cause})` : name);
		/** @param {string} level */
		const namesOf = (level) =>
			labels
				.filter((item) => item.summary.level === level)
				.map((item) =>
					said(
						item.twin ? `${item.title} ${item.source}` : item.title,
						item.summary.short === '—' ? item.summary.text : item.summary.short
					)
				);
		/** @param {string[]} names */
		const list = (names) =>
			names.slice(0, 3).join(' · ') + (names.length > 3 ? ` · +${names.length - 3}` : '');
		const lines = [
			{
				level: 'down',
				label: 'Alerte critique',
				names: [
					...new Set([
						...incidents.map((incident) => said(incident.root.name, incident.root.reason)),
						...loose.map((alert) => alert.service ?? alert.title),
						...namesOf('down')
					])
				]
			},
			{ level: 'warn', label: 'Alerte faible priorité', names: namesOf('warn') }
		]
			.filter((line) => line.names.length)
			.map((line) => ({ ...line, text: list(line.names) }));
		return lines.length
			? lines
			: [{ level: 'ok', label: '', names: [], text: `${labels.length} cartes, rien à signaler` }];
	});
	const worst = $derived(zenLines[0].level);

	/* ---------- Ouvrir, fermer, garder ---------- */
	let jacking = $state('');
	/** @param {string} key */
	function toggle(key) {
		if (open.includes(key)) {
			open = open.filter((other) => other !== key);
			return;
		}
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

	/** @param {{ group?: string, pinned?: string[] }} change */
	async function save(change) {
		if (!onsave) return;
		message = (await onsave({ group: grouping, pinned, ...change })) ?? '';
	}
	/** @param {string} key */
	function pin(key) {
		const next = pinned.includes(key) ? pinned.filter((other) => other !== key) : [...pinned, key];
		save({ pinned: next });
	}
	/** @param {string} next */
	function regroup(next) {
		chosenGroup = next;
		save({ group: next });
	}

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
				reason: 'incident fictif, lancé depuis les réglages'
			},
			path: realIncidents[0]?.path ?? [{ name: 'hôte', kind: 'host' }],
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
	const drawerOpen = $derived(drawerCount > 0 && reducedFor !== incidentsKey);
	const KINDS = { host: 'HÔTE', guest: 'INVITÉ', container: 'CONTENEUR', service: 'SERVICE' };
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
	/** @param {any[]} list */
	function openAll(list) {
		for (const slot of list) if (!open.includes(slot.key)) toggle(slot.key);
	}
	/** Ce qu'un incident touche, les pannes d'abord, et les cartes qu'on peut ouvrir. @param {import('#lib/providers/impact.js').Incident} incident */
	function touchedOf(incident) {
		return [...incident.touched]
			.sort((a, b) => Number(b.down) - Number(a.down))
			.map((item) => ({ ...item, cards: cardsOf(item.name) }));
	}
	/** Le tiroir affiche au plus six maillons touchés, puis « +N ». */
	const SHOWN_TOUCHED = 6;

	/* ---------- Le dock tient sur l'écran ---------- */
	/** @type {HTMLElement | undefined} */
	let dock = $state();
	/** @type {HTMLElement | undefined} */
	let view = $state();
	/**
	 * Chaque cran, du plus discret au plus coûteux pour la scène : une étiquette par ligne tant que tout tient,
	 * puis côte à côte, sans chiffre, serrées, un dock plus large, puis ses socles sur deux colonnes. Posés à la main : la mesure doit voir chaque cran aussitôt.
	 */
	const STEPS = [
		['line', '27%'],
		['', '27%'],
		['bare', '27%'],
		['bare tight', '27%'],
		['bare tight', '33%'],
		['bare tight', '40%'],
		['bare tight two', '40%']
	];
	function fit() {
		if (!dock || !view || !active) return;
		for (const [level, width] of STEPS) {
			dock.dataset.fit = level;
			view.style.setProperty('--dock', width);
			if (dock.scrollHeight <= dock.clientHeight + 1) break;
		}
	}
	$effect(() => {
		void socles;
		void active;
		fit();
	});
	$effect(() => {
		if (!view) return;
		const observer = new ResizeObserver(() => fit());
		observer.observe(view);
		return () => observer.disconnect();
	});

	/* ---------- Une alerte qui naît : un glitch, une fois, et son résumé se décode ---------- */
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
	const WORDS = { ok: 'EN ORDRE', warn: 'ALERTE', down: 'EN PANNE', loading: 'RELEVÉ EN COURS' };

	/* ---------- La scène : une grille qui la remplit, sans trou ni défilement ---------- */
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
	/** Sur un écran étroit, la vue s'empile et défile : les cartes gardent leur taille d'ajout. */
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

	/** Sous son étiquette, au téléphone : toute la largeur, sa hauteur d'ajout. @param {string} type */
	const heightOf = (type) =>
		`height:${(CARD_SIZES[type]?.def ?? [18, 10])[1] * PLATEAU_CELL_REM}rem`;

	/** La place d'une carte ouverte : sa taille d'ajout, sans dépasser la scène. @param {string} type */
	function sizeOf(type) {
		const [w, h] = CARD_SIZES[type]?.def ?? [18, 10];
		return `width:min(100%, ${w * PLATEAU_CELL_REM}rem);height:${h * PLATEAU_CELL_REM}rem`;
	}

	/* ---------- La veille : 45 s sans geste, la scène vide s'endort ---------- */
	/** Sans geste depuis ce temps, la scène vide passe en veille : moins de lumière fixe sur l'écran. */
	const SLEEP_MS = 45_000;
	let asleep = $state(false);
	let sleepTitle = $state('');
	const stateWord = $derived(
		worst === 'down' ? 'DÉGRADÉ' : worst === 'warn' ? 'FONCTIONNEL' : 'NOMINAL'
	);
	// Une carte ouverte, un incident, un écran étroit : on n'endort rien.
	const sleeping = $derived(asleep && !open.length && !drawerOpen && useGrid);
	$effect(() => {
		if (!active || !animated) {
			asleep = false;
			return;
		}
		let last = Date.now();
		let sleptAt = 0;
		const wake = () => {
			last = Date.now();
			// Le geste qui l'a vue s'endormir ne la réveille pas aussitôt.
			if (asleep && last - sleptAt > 800) asleep = false;
		};
		const events = ['pointermove', 'pointerdown', 'keydown', 'wheel'];
		for (const type of events) addEventListener(type, wake, { passive: true });
		const timer = setInterval(() => {
			if (!asleep && Date.now() - last > SLEEP_MS) {
				asleep = true;
				sleptAt = Date.now();
			}
		}, 4000);
		return () => {
			for (const type of events) removeEventListener(type, wake);
			clearInterval(timer);
		};
	});
	/** @type {HTMLElement | undefined} */
	let sleepHead = $state();
	// Le titre se décode une fois en s'endormant, comme celui de l'en-tête ; ensuite, rien qu'un glitch bref
	// de loin en loin.
	$effect(() => {
		if (!sleeping) return;
		const stop = decode(`SYSTÈME : ${stateWord}`, 900, (frame) => (sleepTitle = frame));
		/** @type {ReturnType<typeof setTimeout>} */
		let timer;
		const later = () => {
			timer = setTimeout(
				() => {
					if (sleepHead) glitchSection(sleepHead);
					later();
				},
				6000 + Math.random() * 9000
			);
		};
		later();
		return () => {
			stop();
			clearTimeout(timer);
		};
	});
	/* Autour du titre endormi, les mêmes éclats que près du logo de l'en-tête, à son rythme (`artifacts`, 0 à 100). */
	const BIT_GLYPHS = '!<>-_/[]{}=+*^?#01ABCDEFXYZ';
	const BIT_COLORS = ['var(--acc)', 'var(--sec)', 'var(--color-pink)', 'var(--color-cyan)'];
	const BIT_MS = 170;
	/** @type {{ id: number, x: number, y: number, color: string, text: string, width: number }[]} */
	let bits = $state([]);
	$effect(() => {
		const level = artifacts;
		const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
		if (!sleeping || reduced || level <= 0) return;
		let next = 0;
		/** @type {ReturnType<typeof setTimeout>} */
		let timer;
		const burst = () => {
			const fresh = Array.from({ length: 1 + Math.floor(Math.random() * 3) }, () => {
				const bar = Math.random() < 0.4;
				return {
					id: next++,
					x: Math.random() * 100,
					y: Math.random() * 140 - 20,
					color: BIT_COLORS[Math.floor(Math.random() * BIT_COLORS.length)],
					text: bar ? '' : BIT_GLYPHS[Math.floor(Math.random() * BIT_GLYPHS.length)],
					width: bar ? 1 + Math.random() * 3 : 0
				};
			});
			bits = [...bits, ...fresh];
			// Par l'identifiant : l'état réactif garde des copies, pas ces objets.
			const gone = new Set(fresh.map((bit) => bit.id));
			setTimeout(() => (bits = bits.filter((bit) => !gone.has(bit.id))), BIT_MS);
			timer = setTimeout(burst, pause());
		};
		// La même pause que l'en-tête : environ 3 s au niveau 50, plus vite au-dessus.
		const pause = () => (Math.random() + 0.25) * (6000 * (1 - level / 100) + 300);
		timer = setTimeout(burst, pause());
		return () => {
			clearTimeout(timer);
			bits = [];
		};
	});

	/** L'onde de l'oscilloscope : une sinusoïde dont l'amplitude respire, sur deux largeurs pour boucler. */
	const WAVE = Array.from(
		{ length: 121 },
		(_, i) =>
			`${i ? 'L' : 'M'}${i * 10},${(30 + Math.sin((i * Math.PI) / 10) * (6 + 10 * Math.abs(Math.sin((i * Math.PI) / 60)))).toFixed(1)}`
	).join(' ');
</script>

{#snippet seeButton(/** @type {any} */ alert)}
	{#if alert && !alert.fixed && onsee}
		<button
			type="button"
			class="incident-action font-mono"
			disabled={alert.seen}
			onclick={() => onsee([alert.id])}>{alert.seen ? 'VU ✓' : 'VU'}</button
		>
	{/if}
{/snippet}

<!-- Une carte ouverte : sa barre (nom, GARDER, fermer) et la carte. Au téléphone, sous son étiquette. -->
{#snippet openCard(/** @type {any} */ slot, /** @type {string} */ style, inline = false)}
	{@const { title, source } = nameOf(slot)}
	<div class="scene-cell" class:inline class:jack={jacking === slot.key} {style}>
		<div class="scene-bar font-mono">
			<span class="scene-name">{title}{source ? ` // ${source}` : ''}</span>
			{#if onsave}
				<button
					type="button"
					aria-pressed={pinned.includes(slot.key)}
					title="Garder ouverte au chargement"
					onclick={() => pin(slot.key)}
					>{pinned.includes(slot.key) ? '◆ GARDÉE' : '◇ GARDER'}</button
				>
			{/if}
			<button type="button" onclick={() => toggle(slot.key)} aria-label="Fermer {title}">✕</button>
		</div>
		<div class="scene-card" data-scene={slot.key}>{@render card(slot)}</div>
	</div>
{/snippet}

<!-- Un incident critique sans chaîne : son titre, depuis quand, ses cartes, son lien, VU. -->
{#snippet lone(/** @type {any} */ alert)}
	{@const cards = cardsOf(alert.service ?? alert.id.split(':')[1] ?? '')}
	<div class="incident">
		<div class="incident-head">
			<h2 class="font-mono">{alert.title.toUpperCase()}</h2>
			<span class="why font-mono">
				{[alert.meta, `depuis ${elapsedLabel(now - alert.since)}`].filter(Boolean).join(' · ')}
			</span>
		</div>
		<div class="incident-actions">
			{@render seeButton(alert)}
			{#each cards as slot (slot.key)}
				<button type="button" class="incident-action font-mono" onclick={() => openAll([slot])}
					>{nameOf(slot).title} ▸</button
				>
			{/each}
			{#if alert.href}
				<a
					class="incident-action font-mono"
					href={alert.href}
					target="_blank"
					rel="noopener noreferrer">OUVRIR ↗</a
				>
			{/if}
		</div>
	</div>
{/snippet}

<div class="labels" class:animated bind:this={view}>
	<aside class="dock" bind:this={dock} aria-label="Étiquettes" data-fit="">
		<div class="dock-tools">
			<span class="font-mono text-micro text-label" id="labels-group">SOCLES</span>
			<div class="seg" role="group" aria-labelledby="labels-group">
				{#each [['triage', 'TRIAGE'], ['category', 'RUBRIQUE'], ['host', 'HÔTE']] as [id, text] (id)}
					<button
						type="button"
						class="font-mono"
						aria-pressed={grouping === id}
						onclick={() => regroup(id)}>{text}</button
					>
				{/each}
			</div>
			{#if drawerCount && !drawerOpen}
				<!-- Le tiroir réduit se rouvre d'ici, tant que l'incident dure. -->
				<button type="button" class="pill font-mono" onclick={() => (reducedFor = '')}>
					⚠ {drawerCount > 1 ? `${drawerCount} INCIDENTS` : 'INCIDENT'} · {(
						incidents[0]?.root.name ??
						loose[0]?.title ??
						''
					).toUpperCase()}
				</button>
			{/if}
			{#if message}<span class="message" role="alert">{message}</span>{/if}
			{#if open.length > 1}
				<button type="button" class="close-all font-mono" onclick={() => (open = [])}
					>TOUT FERMER · {open.length}</button
				>
			{/if}
		</div>
		{#each socles as socle, i (socle.id)}
			<section class="socle" class:watch={socle.watch} aria-label={socle.name}>
				<h3 class="socle-head font-mono">
					<span class="addr" aria-hidden="true">0x{two(i + 1)} //</span>
					{socle.name}
					<span class="count" aria-hidden="true">
						{#if socle.watch}
							{socle.items.length ? `· ${two(socle.items.length)} À VOIR` : ''}
						{:else}
							· {two(socle.items.length)}
							{socle.items.length > 1 ? 'MODULES' : 'MODULE'}
						{/if}
					</span>
				</h3>
				{#if !socle.items.length}
					<p class="quiet font-mono">Rien à signaler.</p>
				{/if}
				{#each socle.items.filter(alarm) as label (label.slot.key)}
					{@const isOpen = open.includes(label.slot.key)}
					<button
						type="button"
						class="row {label.summary.level}"
						class:open={isOpen}
						data-label={label.slot.key}
						aria-expanded={isOpen}
						onclick={() => toggle(label.slot.key)}
						onpointerenter={(event) => showHud(event, label)}
						onpointerleave={() => (hud = null)}
						onfocus={(event) => showHud(event, label)}
						onblur={() => (hud = null)}
					>
						<span class="dot {label.summary.level}"></span>
						<span class="name"
							>{label.title}{#if label.twin}<small class="twin font-mono">{label.source}</small
								>{/if}</span
						>
						<span class="text font-mono"
							>{decoding[label.slot.key] ?? (label.summary.text || label.source)}</span
						>
						<span class="caret font-mono" aria-hidden="true">{isOpen ? '▾' : '▸'}</span>
					</button>
					{#if !wide && isOpen}{@render openCard(label.slot, heightOf(label.slot.type), true)}{/if}
				{/each}
				{#if socle.items.some((item) => !alarm(item))}
					<div class="chips">
						{#each socle.items.filter((item) => !alarm(item)) as label (label.slot.key)}
							{@const isOpen = open.includes(label.slot.key)}
							<button
								type="button"
								class="chip"
								class:open={isOpen}
								data-label={label.slot.key}
								aria-expanded={isOpen}
								aria-label="{label.title}{label.source ? ` ${label.source}` : ''}, {label.summary
									.text || WORDS[label.summary.level]}"
								onclick={() => toggle(label.slot.key)}
								onpointerenter={(event) => showHud(event, label)}
								onpointerleave={() => (hud = null)}
								onfocus={(event) => showHud(event, label)}
								onblur={() => (hud = null)}
							>
								<span class="dot {label.summary.level}"></span>
								<span class="name"
									>{label.title}{#if label.twin}<small class="twin font-mono">{label.source}</small
										>{/if}</span
								>
								{#if label.summary.short}<span class="short font-mono">{label.summary.short}</span
									>{/if}
							</button>
							{#if !wide && isOpen}{@render openCard(
									label.slot,
									heightOf(label.slot.type),
									true
								)}{/if}
						{/each}
					</div>
				{/if}
			</section>
		{/each}
	</aside>

	<div class="scene" aria-label="Scène">
		{#if drawerOpen}
			<section class="incidents" aria-label="Incidents" aria-live="polite">
				{#each loose.filter((alert) => alert.fixed) as alert (alert.id)}{@render lone(alert)}{/each}
				{#each incidents as incident (incident.root.name)}
					{@const touched = touchedOf(incident)}
					{@const cards = touched.flatMap((item) => item.cards)}
					{@const muted = mutedOf(incident)}
					<div class="incident">
						<div class="incident-head">
							<h2 class="font-mono">{incident.root.name.toUpperCase()} // EN PANNE</h2>
							<span class="why font-mono">
								{[
									incident.root.reason,
									touched.length ? `${touched.length} touché${touched.length > 1 ? 's' : ''}` : ''
								]
									.filter(Boolean)
									.join(' · ')}
							</span>
						</div>
						<div class="chain">
							{#each incident.path as step, s (s)}
								<div class="knot font-mono">
									<span>{step.name}</span><small>{KINDS[step.kind]}</small>
								</div>
								<span class="link" aria-hidden="true"></span>
							{/each}
							<div class="knot root font-mono" class:beat={animated}>
								<span>{incident.root.name}</span><small>{KINDS[incident.root.kind]}</small>
							</div>
							{#if touched.length}
								<span class="link hot" aria-hidden="true"></span>
								<ul class="fan">
									{#each touched.slice(0, SHOWN_TOUCHED) as item (item.kind + item.name)}
										<li class="hit font-mono" class:down={item.down}>
											<span>{item.name}</span>
											<small>{KINDS[item.kind]}</small>
											{#each item.cards as slot (slot.key)}
												<button type="button" onclick={() => openAll([slot])}
													>{nameOf(slot).title} ▸</button
												>
											{/each}
										</li>
									{/each}
									{#if touched.length > SHOWN_TOUCHED}
										<li class="hit more font-mono">+{touched.length - SHOWN_TOUCHED}</li>
									{/if}
								</ul>
							{/if}
						</div>
						<div class="incident-actions">
							{@render seeButton(alertOf(incident))}
							{#if cards.length > 1}
								<button
									type="button"
									class="incident-action font-mono"
									onclick={() => openAll(cards)}>OUVRIR LES CARTES TOUCHÉES</button
								>
							{/if}
							{#if onmute && incident.root.name !== TEST_ROOT}
								<CardMenu
									id="{uid}-mute-{incident.root.name}"
									label={muted ? `SOURDINE · ${muteEnd(muted)}` : 'SOURDINE'}
									title="Ni bandeau ni notification pour cette panne et ce qui tombe avec elle"
									onopen={() => (muteProblem = '')}
								>
									{#each MUTE_DURATIONS as [label, choice] (label)}
										<button
											type="button"
											class="cw-card-action text-left"
											onclick={(event) => mute(event, alertIdOf(incident), muteUntil(choice))}
											>{label}</button
										>
									{/each}
									{#if muted}
										<button
											type="button"
											class="cw-card-action text-left"
											onclick={(event) => mute(event, alertIdOf(incident), null)}>RÉACTIVER</button
										>
									{/if}
									{#if muteProblem}<p class="m-0 font-mono text-micro">{muteProblem}</p>{/if}
								</CardMenu>
							{/if}
						</div>
					</div>
				{/each}
				{#each loose.filter((alert) => !alert.fixed) as alert (alert.id)}{@render lone(
						alert
					)}{/each}
				<button
					type="button"
					class="incident-close font-mono"
					onclick={() => (reducedFor = incidentsKey)}>RÉDUIRE</button
				>
			</section>
		{/if}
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
			{:else}
				{#if sleeping}
					<div class="sleep {worst}" role="status">
						<div class="drift">
							<div class="sleep-head">
								<h2 bind:this={sleepHead}>{sleepTitle || `SYSTÈME : ${stateWord}`}</h2>
								<span class="sleep-bits" aria-hidden="true">
									{#each bits as bit (bit.id)}
										<span
											class="bit font-mono"
											style="left:{bit.x}%;top:{bit.y}%;color:{bit.color};{bit.width
												? `width:${bit.width}rem;height:3px;background:${bit.color}`
												: ''}">{bit.text}</span
										>
									{/each}
								</span>
							</div>
							{#each zenLines as line (line.level)}
								<p class="font-mono">{line.label ? `${line.label} : ` : ''}{line.text}</p>
							{/each}
							<svg class="scope" viewBox="0 0 600 60" preserveAspectRatio="none" aria-hidden="true"
								><path d={WAVE} /></svg
							>
						</div>
					</div>
				{:else}
					<div class="zen">
						<div class="zen-state {worst}">
							<p class="zen-title">
								SYSTÈME :
								<strong
									>{worst === 'down'
										? 'DÉGRADÉ'
										: worst === 'warn'
											? 'FONCTIONNEL'
											: 'NOMINAL'}</strong
								>
							</p>
							<span class="zen-sep" aria-hidden="true">//</span>
							<div class="zen-lines">
								{#each zenLines as line (line.level)}
									<p class="zen-line {line.level}">
										{#if line.label}<span>{line.label} :</span>{/if}
										<strong>{line.text}</strong>
									</p>
								{/each}
							</div>
						</div>
						{#if servicesSlot}
							<div class="scene-cell zen-services">
								<div class="scene-card">
									{@render card({
										...servicesSlot,
										options: { ...servicesSlot.options, airy: true }
									})}
								</div>
							</div>
						{/if}
					</div>
				{/if}
			{/each}
		</div>
	</div>

	{#if hud}
		{@const { label } = hud}
		<div
			class="hud {label.summary.level}"
			role="tooltip"
			bind:this={hudBox}
			style="left:{hud.x}px;top:{hud.y}px"
		>
			<div class="hud-head">
				<span>{label.title}</span><small class="font-mono">{label.source}</small>
			</div>
			{#if label.summary.text}<div class="hud-text font-mono">{label.summary.text}</div>{/if}
			<div class="hud-state font-mono">{WORDS[label.summary.level]}</div>
		</div>
	{/if}
</div>

<style>
	/* Le dock à gauche, la scène à droite ; le dock ne défile pas, il se resserre (voir `fit`). */
	.labels {
		--trace: color-mix(in srgb, var(--acc) 22%, transparent);
		--pad: color-mix(in srgb, var(--acc) 30%, #000);
		display: grid;
		grid-template-columns: minmax(15rem, var(--dock, 27%)) minmax(0, 1fr);
		gap: 0.75rem;
		height: 100%;
		min-height: 0;
	}
	.dock {
		min-height: 0;
		overflow-y: auto;
		display: grid;
		gap: 0.5rem;
		align-content: start;
	}
	.dock-tools {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		flex-wrap: wrap;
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
	/* Au bout de la barre, contre la scène qu'il vide ; les cartes gardées se rouvriront au chargement. */
	.close-all {
		margin-left: auto;
		min-height: var(--hit);
		padding: 0 0.75rem;
		border: 1px solid var(--color-line);
		font-size: var(--text-micro);
		letter-spacing: 0.08em;
		color: var(--color-label);
	}
	.close-all:hover {
		border-color: var(--acc);
		color: #fff;
	}
	.pill {
		min-height: var(--hit);
		padding: 0 0.9rem;
		font-size: var(--text-micro);
		font-weight: 700;
		letter-spacing: 0.1em;
		color: #000;
		background: var(--color-red);
		clip-path: polygon(0.5rem 0, 100% 0, calc(100% - 0.5rem) 100%, 0 100%);
	}

	/* Un socle : un bus le long du bord, une piste par rangée de puces, une pastille de chaque côté. */
	.socle {
		position: relative;
		border: 1px solid var(--color-line-soft);
		background: rgb(11 11 13 / 0.85);
	}
	.socle::before {
		content: '';
		position: absolute;
		left: 3px;
		top: 1.9rem;
		bottom: 0.5rem;
		width: 1px;
		background: var(--trace);
	}
	.socle.watch {
		border-color: color-mix(in srgb, var(--color-warn) 50%, transparent);
	}
	.socle-head {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		margin: 0;
		padding: 0.25rem 0.6rem;
		border-bottom: 1px solid var(--color-line-soft);
		font-size: 0.78rem;
		font-weight: 700;
		letter-spacing: 0.14em;
		color: var(--color-bright);
	}
	.socle.watch .socle-head {
		color: var(--color-warn);
	}
	.addr {
		color: var(--acc);
		font-weight: 400;
		letter-spacing: 0.04em;
	}
	.socle.watch .addr {
		color: var(--color-warn);
	}
	.count {
		margin-left: auto;
		font-weight: 400;
		color: var(--color-label);
		letter-spacing: 0.08em;
	}
	.quiet {
		margin: 0;
		padding: 0.5rem 0.6rem;
		font-size: 0.75rem;
		color: var(--color-label);
	}

	.dot {
		flex: none;
		width: 0.5rem;
		height: 0.5rem;
		border-radius: 50%;
		background: var(--color-green);
		opacity: 0.6;
	}
	.dot.warn {
		background: var(--color-warn);
		opacity: 1;
		box-shadow: 0 0 0.5rem var(--color-warn);
	}
	.dot.down {
		background: var(--color-red);
		opacity: 1;
		box-shadow: 0 0 0.5rem var(--color-red);
	}
	.dot.loading {
		background: var(--color-label);
	}
	.name {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 0.82rem;
		letter-spacing: 0.1em;
		color: var(--color-label);
		white-space: nowrap;
	}
	/* La source sous le titre, quand deux étiquettes portent le même. */
	.twin {
		display: block;
		font-size: 0.62rem;
		font-weight: 400;
		letter-spacing: 0.06em;
		line-height: 1;
		color: var(--acc);
	}

	/* Une étiquette en alerte : sa ligne entière, avec son résumé. */
	.row {
		position: relative;
		display: flex;
		align-items: center;
		gap: 0.5rem;
		width: 100%;
		min-height: var(--hit);
		padding: 0 0.5rem 0 0.75rem;
		border-bottom: 1px solid var(--color-line-soft);
		text-align: left;
	}
	.row .name,
	.row:hover .name,
	.row.open .name {
		color: #fff;
	}
	.row .text {
		flex: 1;
		min-width: 0;
		font-size: 0.72rem;
		line-height: 1.25;
		color: var(--color-bright);
		overflow-wrap: anywhere;
	}
	.caret {
		color: var(--color-label);
	}
	.row.open {
		background: color-mix(in srgb, var(--acc) 8%, transparent);
	}
	.row::before {
		content: '';
		position: absolute;
		left: 1px;
		top: 50%;
		width: 4px;
		height: 4px;
		margin-top: -2px;
		background: var(--pad);
	}
	.row.warn::before {
		background: var(--color-warn);
		box-shadow: 0 0 6px var(--color-warn);
	}
	.row.down::before {
		background: var(--color-red);
		box-shadow: 0 0 6px var(--color-red);
	}

	/* Les puces : les étiquettes au calme, côte à côte, sur leur piste. */
	.chips {
		--pitch: calc(var(--hit) + 4px);
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(10.5rem, 1fr));
		gap: 4px;
		padding: 6px;
		background: repeating-linear-gradient(
			to bottom,
			transparent 0 calc(var(--hit) / 2 - 1px),
			var(--trace) calc(var(--hit) / 2 - 1px) calc(var(--hit) / 2),
			transparent calc(var(--hit) / 2) var(--pitch)
		);
		background-position: 0 6px;
	}
	.chip {
		position: relative;
		min-width: 0;
		min-height: var(--hit);
		display: flex;
		align-items: center;
		gap: 0.45rem;
		padding: 0 0.6rem;
		border: 1px solid var(--color-line-soft);
		background: #0b0b0d;
		text-align: left;
	}
	.chip:hover {
		border-color: var(--color-line);
	}
	.chip:hover .name,
	.chip.open .name {
		color: #fff;
	}
	.chip.open {
		border-color: var(--acc);
		background: color-mix(in srgb, var(--acc) 7%, #0b0b0d);
	}
	.chip::before,
	.chip::after {
		content: '';
		position: absolute;
		top: 50%;
		width: 4px;
		height: 4px;
		margin-top: -2px;
		background: var(--pad);
	}
	.chip::before {
		left: -3px;
	}
	.chip::after {
		right: -3px;
	}
	.chip:hover::before,
	.chip:hover::after,
	.chip.open::before,
	.chip.open::after {
		background: var(--acc);
		box-shadow: 0 0 6px var(--acc);
	}
	.short {
		margin-left: auto;
		font-size: 0.72rem;
		color: var(--color-bright);
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
	}
	/* Les crans du dock, posés par `fit` quand la place manque. */
	.dock:global([data-fit~='bare']) .short {
		display: none;
	}
	.dock:global([data-fit~='line']) .chips {
		grid-template-columns: minmax(0, 1fr);
	}
	.dock:global([data-fit~='bare']) .chips {
		grid-template-columns: repeat(auto-fill, minmax(8rem, 1fr));
	}
	.dock:global([data-fit~='bare']) .chips {
		--pitch: calc(var(--hit) + 3px);
		gap: 3px;
	}
	.dock:global([data-fit~='tight']) .chip {
		padding: 0 0.4rem;
		gap: 0.3rem;
	}
	.dock:global([data-fit~='tight']) .name {
		font-size: 0.72rem;
		letter-spacing: 0.06em;
	}
	.dock:global([data-fit~='two']) {
		display: block;
		columns: 2;
		column-gap: 0.5rem;
	}
	.dock:global([data-fit~='two']) > * {
		break-inside: avoid;
		margin-bottom: 0.5rem;
	}

	/* La scène : les cartes ouvertes à leur taille d'ajout ; elle seule peut défiler. */
	.scene {
		min-height: 0;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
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
	/* Au téléphone, la carte s'ouvre sous son étiquette, sur toute la largeur du socle. */
	.scene-cell.inline {
		grid-column: 1 / -1;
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

	/* Le tiroir d'incident : la chaîne de ce qui porte la panne, puis ce qui tombe avec elle. */
	.incidents {
		position: relative;
		width: 100%;
		display: grid;
		gap: 0.75rem;
		padding: 0.75rem 0.9rem;
		border: 1px solid var(--color-red);
		background: linear-gradient(90deg, rgb(255 26 26 / 0.1), rgb(0 0 0 / 0.7) 60%);
	}
	/* Les actions à droite de la chaîne, sous RÉDUIRE : le tiroir n'a pas de ligne de boutons à lui. */
	.incident {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		column-gap: 1rem;
		row-gap: 0.6rem;
	}
	.incident-head {
		grid-column: 1 / -1;
	}
	.incident + .incident {
		padding-top: 0.75rem;
		border-top: 1px solid var(--color-line);
	}
	.incident-head {
		display: flex;
		align-items: baseline;
		gap: 0.75rem;
		flex-wrap: wrap;
		padding-right: 6rem;
	}
	.incident-head h2 {
		margin: 0;
		font-size: 0.95rem;
		letter-spacing: 0.12em;
		color: #fff;
	}
	.why {
		font-size: 0.75rem;
		color: var(--color-label);
	}
	.chain {
		display: flex;
		align-items: center;
		overflow-x: auto;
		padding-bottom: 0.25rem;
	}
	.knot {
		flex: none;
		display: grid;
		gap: 0.1rem;
		padding: 0.45rem 0.7rem;
		border: 1px solid var(--color-line);
		background: #0b0b0d;
		font-size: 0.78rem;
		color: var(--color-bright);
	}
	.knot small,
	.hit small {
		font-size: 0.64rem;
		letter-spacing: 0.08em;
		color: var(--color-label);
	}
	.knot.root {
		border-color: var(--color-red);
		box-shadow: 0 0 0.75rem rgb(255 26 26 / 0.35);
	}
	/* Le maillon en cause bat comme l'électrocardiogramme : un double battement de halo. */
	.knot.root.beat {
		animation: beat 1.4s infinite;
	}
	@keyframes beat {
		0%,
		40%,
		100% {
			box-shadow: 0 0 0.6rem rgb(255 26 26 / 0.3);
		}
		8% {
			box-shadow: 0 0 1.4rem rgb(255 26 26 / 0.85);
		}
		16% {
			box-shadow: 0 0 0.5rem rgb(255 26 26 / 0.3);
		}
		24% {
			box-shadow: 0 0 1.1rem rgb(255 26 26 / 0.7);
		}
	}
	.link {
		flex: none;
		position: relative;
		width: 2rem;
		height: 2px;
		background: var(--color-label);
	}
	.link::after {
		content: '';
		position: absolute;
		right: -1px;
		top: -4px;
		border: 5px solid transparent;
		border-left-color: var(--color-label);
		border-right: 0;
	}
	.link.hot {
		background: var(--color-red);
	}
	.link.hot::after {
		border-left-color: var(--color-red);
	}
	.fan {
		flex: none;
		position: relative;
		display: grid;
		gap: 0.35rem;
		margin: 0;
		padding: 0 0 0 1rem;
		list-style: none;
	}
	.fan::before {
		content: '';
		position: absolute;
		left: 0;
		top: 1rem;
		bottom: 1rem;
		width: 2px;
		background: var(--color-red);
	}
	.hit {
		position: relative;
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 2.2rem;
		padding: 0 0.6rem;
		border: 1px solid var(--color-line);
		background: #0b0b0d;
		font-size: 0.75rem;
		color: var(--color-ink);
	}
	.hit::before {
		content: '';
		position: absolute;
		left: calc(-1rem - 1px);
		top: 50%;
		width: 1rem;
		height: 2px;
		background: var(--color-red);
	}
	.hit.down {
		color: #fff;
		border-color: rgb(255 26 26 / 0.6);
	}
	.hit button {
		min-height: 1.8rem;
		padding: 0 0.5rem;
		border: 1px solid var(--color-line);
		font-size: 0.66rem;
		letter-spacing: 0.06em;
		color: var(--acc);
	}
	.hit button:hover {
		border-color: var(--acc);
	}
	.incident-action,
	.incident-close {
		min-height: var(--hit);
		padding: 0 0.9rem;
		border: 1px solid var(--color-line);
		font-size: var(--text-micro);
		letter-spacing: 0.08em;
		color: var(--color-bright);
		justify-self: start;
	}
	.incident-actions {
		grid-column: 2;
		grid-row: 2;
		align-self: end;
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		align-items: center;
		gap: 0.5rem;
	}
	.incident-action:hover,
	.incident-close:hover {
		border-color: var(--acc);
	}
	.incident-close {
		position: absolute;
		top: 0.5rem;
		right: 0.6rem;
		color: var(--color-label);
	}

	/* ZEN : la scène vide dit l'état d'ensemble et garde les services sous la main. */
	.zen {
		display: grid;
		gap: 1rem;
		align-content: start;
		width: 100%;
		height: 100%;
		min-height: 0;
		grid-template-rows: auto minmax(0, 1fr);
	}
	.zen-state {
		display: flex;
		align-items: baseline;
		gap: 0.4rem 1.5rem;
		flex-wrap: wrap;
	}
	.zen-title {
		margin: 0;
		font: 700 1.3rem/1 var(--font-display);
		letter-spacing: 0.08em;
		color: var(--color-label);
	}
	.zen-title strong {
		font: 700 2.2rem/1 var(--font-display);
		letter-spacing: 0.06em;
		color: var(--color-green);
	}
	.zen-state.warn strong {
		color: var(--color-warn);
	}
	.zen-state.down strong {
		color: var(--color-red);
	}
	.zen-sep {
		font: 700 1.3rem/1 var(--font-display);
		color: var(--color-label);
	}
	.zen-lines {
		display: grid;
		gap: 0.45rem;
	}
	/* La ligne parle comme « SYSTÈME : » : même police, même gris ; les noms prennent la couleur de la gravité. */
	.zen-line {
		margin: 0;
		font: 700 1.3rem/1 var(--font-display);
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--color-label);
	}
	.zen-line strong {
		font-weight: inherit;
		color: var(--color-bright);
	}
	.zen-line.warn strong {
		color: var(--color-warn);
	}
	.zen-line.down strong {
		color: var(--color-red);
	}
	/* La veille : le titre en grand, un oscilloscope lent, le tout qui dérive contre le marquage. Pas à pas :
	   une animation continue ferait redessiner la page à chaque image de l'écran. */
	.sleep {
		width: 100%;
		height: 100%;
		display: grid;
		place-items: center;
	}
	.drift {
		display: grid;
		gap: 0.7rem;
		justify-items: center;
		text-align: center;
		width: min(100%, 48rem);
		animation: drift 90s steps(90) infinite alternate;
	}
	.sleep h2 {
		margin: 0;
		font: 700 clamp(2.4rem, 5vw, 4.6rem)/1 var(--font-display);
		letter-spacing: 0.08em;
		white-space: nowrap;
		color: var(--color-green);
		text-shadow: 0 0 24px rgb(122 212 106 / 0.35);
	}
	.sleep.warn h2 {
		color: var(--color-warn);
		text-shadow: 0 0 24px rgb(255 159 28 / 0.35);
	}
	.sleep.down h2 {
		color: var(--color-red);
		text-shadow: 0 0 24px rgb(255 26 26 / 0.4);
	}
	.sleep-head {
		position: relative;
	}
	.sleep-bits {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}
	.bit {
		position: absolute;
		font-size: 0.9rem;
		font-weight: 700;
		line-height: 1;
	}
	.sleep p {
		margin: 0;
		font-size: 0.85rem;
		color: var(--color-label);
	}
	.scope {
		width: 100%;
		height: 3.75rem;
		overflow: hidden;
	}
	.scope path {
		fill: none;
		stroke: var(--acc);
		stroke-width: 1.5;
		opacity: 0.7;
		transform-box: fill-box;
		animation: scope 24s steps(240) infinite;
	}
	@keyframes scope {
		to {
			transform: translateX(-50%);
		}
	}
	@keyframes drift {
		from {
			transform: translate(-14px, -10px);
		}
		to {
			transform: translate(14px, 10px);
		}
	}
	.zen-services {
		width: 100%;
		min-height: 0;
	}
	/* Étirée sur la scène, la matrice de Services prendrait des cases de 3 rem : elle reste petite ici. */
	.zen-services :global(.cells) {
		max-height: calc(var(--rows) * 1.25rem);
		max-width: calc(var(--cols) * 1.25rem);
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

	@media (max-width: 760px) {
		.labels {
			grid-template-columns: minmax(0, 1fr);
			height: auto;
		}
		.dock {
			overflow: visible;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.knot.root.beat,
		.animated .scene-cell.jack .scene-card,
		.animated .scene-cell.jack::after,
		.drift,
		.scope path {
			animation: none;
		}
	}
</style>
