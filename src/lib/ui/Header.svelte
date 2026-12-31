<script>
	import { assistantPanel } from '#lib/assistant/panel.svelte.js';
	import WeatherIcon from '#lib/widgets/weather/WeatherIcon.svelte';
	import AdminBadge from './AdminBadge.svelte';
	import BrandBadge from './BrandBadge.svelte';
	import { adminMode, closeAdmin } from './admin-mode.svelte.js';
	import { onMount, tick, untrack } from 'svelte';
	import { autoScroll } from '#lib/fx/auto-scroll.js';
	import { decode } from '#lib/fx/decode.js';
	import { rootRem } from '#lib/fx/rem.js';
	import { locale, t } from '#lib/i18n/t.js';

	/**
	 * @type {{
	 *   title: string,
	 *   brand: string | null,
	 *   host: string,
	 *   version: string,
	 *   demoLabel: string | null,
	 *   artifacts: number,
	 *   logoGlitch: number,
	 *   titleSeconds?: number,
	 *   badgeSeconds?: number,
	 *   decodeMs?: number,
	 *   animations: boolean,
	 *   query: string,
	 *   searchCount: number | null,
	 *   searchHits?: { id: string, label: string, sub?: string, href?: string, onclick?: () => void }[],
	 *   onsearch: () => void,
	 *   onedit?: () => void,
	 *   editOff?: boolean,
	 *   editing?: boolean,
	 *   nav?: import('svelte').Snippet,
	 *   alertButton?: import('svelte').Snippet,
	 *   places?: Partial<Record<'logo' | 'desks' | 'tools' | 'clock', number | null>> | null,
	 *   snapLines?: () => { starts: number[], ends: number[] },
	 *   onplace?: (block: 'logo' | 'desks' | 'tools' | 'clock', value: number | null) => void,
	 *   editAnywhere?: boolean,
	 *   low?: boolean,
	 *   outside?: boolean,
	 *   weather?: { temp: number | null, kind: string, night?: boolean, label: string, place: string } | null,
	 *   greeting?: string | null,
	 *   netrunner?: string,
	 *   waiting?: boolean
	 * }}
	 */
	let {
		title,
		brand,
		host,
		version,
		demoLabel,
		artifacts,
		logoGlitch,
		titleSeconds = 12,
		badgeSeconds = 4,
		decodeMs = 900,
		animations,
		query = $bindable(),
		searchCount,
		searchHits = [],
		onsearch,
		onedit,
		editOff = false,
		editing = false,
		nav,
		alertButton,
		places = null,
		outside = false,
		snapLines = () => ({ starts: [], ends: [] }),
		onplace,
		editAnywhere = false,
		low = false,
		waiting = false,
		weather = null,
		greeting = null,
		netrunner = ''
	} = $props();

	/** Un bloc aimanté se colle à un repère ou à un bord à moins de 12 px. */
	const SNAP_PX = 12;
	/** Au clavier, sans repère de ce côté, un bloc avance de 16 px. */
	const STEP_PX = 16;
	/** Sous ce déplacement, c'est un clic : les boutons du bloc restent utilisables en édition. */
	const DRAG_PX = 5;
	/** Les quatre blocs de l'en-tête, dans leur ordre, qui ne change pas. */
	const BLOCKS = /** @type {const} */ (['logo', 'desks', 'tools', 'clock']);
	/** @type {Record<(typeof BLOCKS)[number], string>} */
	const BLOCK_NAMES = {
		logo: t('le logo'),
		desks: t('les desks'),
		tools: t('la recherche et les réglages'),
		clock: t('l’horloge')
	};

	/** @type {HTMLElement | undefined} */
	let head = $state();
	/** @type {HTMLElement | undefined} */
	let identityBox = $state();
	/** @type {HTMLElement | undefined} */
	let desksSlot = $state();
	/** @type {HTMLElement | undefined} */
	let toolsSlot = $state();
	/** @type {HTMLElement | undefined} */
	let clockBox = $state();
	/** @type {HTMLElement | undefined} */
	let demoBox = $state();
	/** @type {HTMLElement | undefined} */
	let alertHost = $state();
	/** @type {HTMLInputElement | undefined} */
	let searchInput = $state();
	let searchFocused = $state(false);
	/** Ouverte au focus, et tant qu'elle contient quelque chose. */
	const searchOpen = $derived(searchFocused || !!query);
	let wideScreen = $state(false);
	/** Le bloc qu'on tire, mis en avant. @type {string | null} */
	let moving = $state(null);
	/**
	 * Marge gauche de chaque bloc, qui le pose à sa place ; `null` tant que rien n'est mesuré : la
	 * recherche et l'horloge restent alors à droite, comme avant.
	 * @type {Record<(typeof BLOCKS)[number], number> | null}
	 */
	let margins = $state(null);
	/** La recherche collée aux desks : les deux chaînes n'en font qu'une. */
	let joined = $state(false);
	/** Le chevauchement de deux maillons d'une chaîne (`cw-chain-item`, `margin-left`). */
	const CHAIN_OVERLAP_REM = 0.28;

	/** La forme la plus large du bouton d'alerte, en rem. */
	const ALERT_MAX_REM = 22;

	/** @param {(typeof BLOCKS)[number]} block */
	const elementOf = (block) =>
		block === 'logo'
			? identityBox
			: block === 'desks'
				? desksSlot
				: block === 'tools'
					? toolsSlot
					: clockBox;

	/**
	 * Une largeur sans arrondi au pixel : `offsetWidth` en est un, et décalait d'un pixel un bloc aligné
	 * sur une carte.
	 * @param {HTMLElement} element
	 */
	const exactWidth = (element) =>
		parseFloat(getComputedStyle(element).width) || element.offsetWidth;

	/**
	 * Ce qu'il faut pour placer les blocs : la largeur de l'en-tête, celle de chaque bloc, l'écart qui
	 * les sépare, et la place où chacun se range de lui-même.
	 */
	function measure(alertAt = 2) {
		const elements = BLOCKS.map(elementOf);
		if (!head || !wideScreen || elements.some((element) => !element)) return null;
		const width = exactWidth(head);
		const gap = parseFloat(getComputedStyle(head).columnGap) || 0;
		const widths = elements.map((element) => exactWidth(/** @type {HTMLElement} */ (element)));
		// Le badge de démonstration se tient entre les desks et la recherche.
		const demo = demoBox ? demoBox.offsetWidth + gap : 0;
		// Le bouton d'alerte garde sa place réduite (44 px et ses marges) devant le bloc `alertAt`, avec ou
		// sans panne : rien ne bouge à son arrivée ni à son départ.
		const rem = rootRem();
		const reserve = Math.max(2.75 * rem, 44) + 0.75 * rem;
		/** L'écart avant le bloc `i`. @param {number} i */
		const space = (i) => (i === alertAt ? Math.max(gap, reserve) : gap) + (i === 2 ? demo : 0);
		const natural = [0, widths[0] + gap, 0, width - widths[3]];
		natural[2] = natural[3] - gap - widths[2];
		// Ce que les autres blocs laissent aux desks : au-delà, leurs onglets passent à la ligne.
		deskRoom = width - widths[0] - widths[2] - widths[3] - space(1) - space(2) - space(3);
		return { width, widths, space, natural, gap, demo, rem };
	}

	/**
	 * La recherche réglée contre les desks ne laisse pas de vide devant elle : le bouton d'alerte passe
	 * alors devant les desks.
	 */
	function layout() {
		const m = measure();
		if (!m || (places?.desks == null && places?.tools == null)) return m && { m, alertAt: 2 };
		const wanted = wantedOf(m);
		const glued = wanted[2] - wanted[1] - m.widths[1] - m.demo <= m.gap + 1;
		return glued ? { m: /** @type {typeof m} */ (measure(1)), alertAt: 1 } : { m, alertAt: 2 };
	}

	/**
	 * Pose le bouton d'alerte à gauche de son bloc, dans la forme la plus large qui tient.
	 * @param {number[]} lefts
	 * @param {NonNullable<ReturnType<typeof measure>>} m
	 * @param {number} alertAt
	 */
	function placeAlert(lefts, m, alertAt) {
		if (!alertHost || !toolsSlot) return;
		const free =
			lefts[alertAt] - lefts[alertAt - 1] - m.widths[alertAt - 1] - (alertAt === 2 ? m.demo : 0);
		alertHost.style.setProperty('--al-x', `${lefts[alertAt] - 0.4 * m.rem}px`);
		alertHost.style.setProperty('--al-y', `${toolsSlot.offsetTop + toolsSlot.offsetHeight / 2}px`);
		const button = /** @type {HTMLElement | null} */ (alertHost.firstElementChild);
		if (!button) return;
		const max = Math.min(free - 0.75 * m.rem, ALERT_MAX_REM * m.rem);
		for (const form of ['full', 'count', 'icon']) {
			button.dataset.form = form;
			if (button.offsetWidth <= max) break;
		}
	}

	/**
	 * Les places voulues, en pixels. Sans réglage, le logo est à gauche et l'horloge à droite ; les
	 * desks suivent le logo, la recherche et les réglages suivent l'horloge, où qu'ils soient.
	 * @param {NonNullable<ReturnType<typeof measure>>} m
	 * @param {Partial<Record<number, number>>} [held] Une place imposée, en pixels, par indice de bloc.
	 */
	function wantedOf(m, held = {}) {
		const { width, widths, space } = m;
		/** @param {number} i */
		const set = (i) => {
			if (held[i] !== undefined) return held[i];
			const value = places?.[BLOCKS[i]];
			return typeof value === 'number' ? value * width : null;
		};
		const logo = set(0) ?? 0;
		const clock = set(3) ?? width - widths[3];
		return [
			logo,
			set(1) ?? logo + widths[0] + space(1),
			set(2) ?? clock - space(3) - widths[2],
			clock
		];
	}

	/**
	 * Range les blocs dans leur ordre, sans chevauchement et dans l'en-tête. Le bloc `held`, qu'on tire,
	 * passe en premier : ses voisins s'écartent devant lui, jusqu'aux bords.
	 * @param {number[]} wanted
	 * @param {NonNullable<ReturnType<typeof measure>>} m
	 * @param {number} [held]
	 */
	function arrange(wanted, m, held = -1) {
		const { width, widths, space } = m;
		const lefts = [...wanted];
		if (held >= 0) {
			let min = 0;
			for (let j = 0; j < held; j += 1) min += widths[j] + space(j + 1);
			let max = width - widths[held];
			for (let j = held + 1; j < BLOCKS.length; j += 1) max -= widths[j] + space(j);
			lefts[held] = Math.min(max, Math.max(min, lefts[held]));
		}
		lefts[0] = Math.max(0, lefts[0]);
		for (let i = 1; i < BLOCKS.length; i += 1) {
			if (i === held) continue;
			lefts[i] = Math.max(lefts[i], lefts[i - 1] + widths[i - 1] + space(i));
		}
		lefts[3] = Math.min(lefts[3], width - widths[3]);
		for (let i = 2; i >= 0; i -= 1) {
			if (i === held) continue;
			lefts[i] = Math.min(lefts[i], lefts[i + 1] - space(i + 1) - widths[i]);
		}
		lefts[0] = Math.max(0, lefts[0]);
		return lefts;
	}

	/** Dernier placement connu des blocs : évite de tout remesurer quand seul le bouton d'alerte change. @type {{ lefts: number[], m: NonNullable<ReturnType<typeof measure>>, alertAt: number } | null} */
	let lastAlertBox = null;

	/**
	 * Pose les quatre blocs à leur place réglée, dans leur ordre, sans qu'aucun en recouvre un autre ni
	 * sorte de l'en-tête. Sans place réglée : le logo à gauche, les desks à sa suite, la recherche et
	 * les réglages contre l'horloge, l'horloge à droite.
	 */
	function place() {
		const found = layout();
		if (!found) {
			lastAlertBox = null;
			margins = null;
			return;
		}
		const { m, alertAt } = found;
		const lefts = arrange(wantedOf(m), m);
		lastAlertBox = { lefts, m, alertAt };
		placeAlert(lefts, m, alertAt);
		const { widths } = m;
		// Les marges partent de l'écart que le flux insère vraiment : la réserve du bouton d'alerte en fait partie.
		const space = (/** @type {number} */ i) => m.gap + (i === 2 ? m.demo : 0);
		const tools = lefts[2] - (lefts[1] + widths[1] + space(2));
		// Collée aux desks (et sans badge de démo entre eux), la recherche rejoint leur chaîne : l'écart
		// de l'en-tête disparaît et `>_` s'emboîte sous le `+`, du même biseau que deux onglets. L'horloge
		// rattrape ce recul pour ne pas bouger.
		joined = !demoBox && tools < 1;
		const rem = rootRem();
		const overlap = joined ? space(2) + CHAIN_OVERLAP_REM * rem : 0;
		// Sans arrondi : arrondies au pixel, les marges s'ajoutaient d'un bloc à l'autre et décalaient un bloc
		// aligné sur une carte.
		margins = {
			logo: lefts[0],
			desks: lefts[1] - (lefts[0] + widths[0] + space(1)),
			tools: tools - overlap,
			clock: lefts[3] - (lefts[2] + widths[2] + space(3)) + overlap
		};
	}

	$effect(() => {
		// Ce qui déplace les blocs : leur place réglée, la largeur du logo, le mode édition.
		void [places?.logo, places?.desks, places?.tools, places?.clock, editing];
		void wideScreen;
		// La recherche prend sa largeur finale d'un coup : ses voisins se recalent dans la même image.
		void searchOpen;
		place();
	});

	/** L'ouverture en cours, de 0 (repliée) à 1 (ouverte) : tout son déroulé en découle (`--unroll`). */
	const UNROLL = { duration: 260, easing: 'ease-out' };
	/** Ce que la recherche déplace en s'ouvrant, bouton par bouton : sur un écran étroit, ils changent de ligne. */
	const SLIDING = '.search, .prompt, .actions, .admin, .identity, .desk-btn, .demo, .clock-block';
	/** @type {Animation | null} */
	let unrolling = null;
	/** L'en-tête tel qu'il se voit avant le changement. @type {ReturnType<typeof look> | null} */
	let before = null;

	function look() {
		const box = head?.querySelector('.search')?.getBoundingClientRect();
		if (!head || !box) return null;
		return {
			// En se repliant, le champ garde sa largeur d'ouverture : la vraie est notée.
			width: parseFloat(
				head.classList.contains('folding')
					? head.style.getPropertyValue('--folded')
					: `${box.width}`
			),
			height: box.height,
			share: unrolling ? parseFloat(getComputedStyle(head).getPropertyValue('--unroll')) : null,
			boxes: new Map(
				[.../** @type {NodeListOf<HTMLElement>} */ (head.querySelectorAll(SLIDING))].map(
					(element) => [element, element.getBoundingClientRect()]
				)
			)
		};
	}

	/** Le déroulé est fini, ou repart dans l'autre sens : rien n'en reste. */
	function settle() {
		unrolling?.cancel();
		unrolling = null;
		if (!head) return;
		head.classList.remove('unrolling', 'folding');
		for (const name of ['--folded', '--unfolded', '--low']) head.style.removeProperty(name);
		for (const element of /** @type {NodeListOf<HTMLElement>} */ (head.querySelectorAll(SLIDING)))
			for (const name of ['translate', 'opacity']) element.style.removeProperty(name);
	}

	/**
	 * La recherche se déroule depuis sa loupe, ou s'y replie. La mise en page est déjà la finale : seul le
	 * dessin bouge, chaque bloc partant de là où il se voyait, même au milieu d'un déroulé.
	 * @param {boolean} open
	 */
	function unroll(open) {
		const was = before;
		before = null;
		if (!head || !was) return;
		settle();
		if (head.closest('.still') || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		const now = look();
		if (!now || now.width === was.width) return;
		const to = open ? 1 : 0;
		const from = was.share ?? 1 - to;
		if (from === to) return;
		head.style.setProperty('--folded', `${open ? was.width : now.width}px`);
		head.style.setProperty('--unfolded', `${open ? now.width : was.width}px`);
		head.style.setProperty('--low', `${now.height}px`);
		// En se repliant, le champ garde son contenu et sa largeur d'ouverture : seule sa découpe rétrécit.
		head.classList.add('unrolling');
		head.classList.toggle('folding', !open);
		const drawn = look()?.boxes;
		const left = open ? '(1 - var(--unroll))' : 'var(--unroll)';
		/** De la place d'avant à la place finale, depuis celle où le navigateur le dessine. */
		const path = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ c) =>
			`calc(${b - c}px + ${left} * ${(a - b) / Math.abs(from - to)}px)`;
		const search = /** @type {HTMLElement} */ (head.querySelector('.search'));
		for (const [element, end] of now.boxes) {
			const start = was.boxes.get(element);
			const base = drawn?.get(element);
			if (!start || !base || !end.width || !start.width) continue;
			if (element.matches('.prompt')) {
				// La loupe suit déjà le champ : seul compte son écart à lui.
				const [a, b, c] = [was, now, { boxes: drawn }].map(
					({ boxes }) => (boxes?.get(element)?.left ?? 0) - (boxes?.get(search)?.left ?? 0)
				);
				element.style.translate = path(a, b, c);
				continue;
			}
			const lineChange = Math.abs(start.top - end.top) > end.height / 2;
			// Passé à une autre ligne, un bouton couperait le champ en travers : il apparaît à sa place.
			if (lineChange && element !== search) {
				element.style.opacity = open
					? 'calc(2 * var(--unroll) - 1)'
					: 'calc(1 - 5 * var(--unroll))';
				continue;
			}
			const y = lineChange ? end.top : start.top;
			if (Math.hypot(start.left - end.left, y - end.top) < 0.5) continue;
			element.style.translate = `${path(start.left, end.left, base.left)} ${path(y, end.top, base.top)}`;
		}
		unrolling = head.animate({ '--unroll': [from, to] }, UNROLL);
		// Une image d'avance : la première dessinée bouge déjà.
		unrolling.currentTime = 1000 / 60;
		unrolling.onfinish = settle;
	}

	$effect.pre(() => {
		void searchOpen;
		before = untrack(look);
	});
	$effect(() => {
		const open = searchOpen;
		// La place des desks découle des marges : un second passage pose la mise en page finale avant le départ.
		tick()
			.then(place)
			.then(tick)
			.then(() => unroll(open));
	});

	onMount(() => {
		const query = matchMedia('(min-width: 1181px)');
		const sync = () => {
			wideScreen = query.matches;
			place();
		};
		sync();
		query.addEventListener('change', sync);
		// La recherche qui s'ouvre, un desk de plus : un bloc change de largeur, tout se recale.
		// Tout de suite, avant l'affichage : à l'image suivante, les blocs se verraient un instant à l'ancienne place.
		const observer = new ResizeObserver(place);
		for (const element of [head, ...BLOCKS.map(elementOf)]) if (element) observer.observe(element);
		// Le bouton d'alerte arrive, ou son texte change : sa forme se rechoisit sans remesurer tout l'en-tête.
		const texts = new MutationObserver(() => {
			if (!alertHost?.firstElementChild) return;
			if (lastAlertBox) placeAlert(lastAlertBox.lefts, lastAlertBox.m, lastAlertBox.alertAt);
			else place();
		});
		if (alertHost)
			texts.observe(alertHost, { childList: true, subtree: true, characterData: true });
		return () => {
			query.removeEventListener('change', sync);
			observer.disconnect();
			texts.disconnect();
		};
	});

	/**
	 * Où un bloc s'aimante, en pixels depuis le bord gauche de l'en-tête : son bord gauche aux bords gauches
	 * (de l'en-tête, du plateau, des cartes), son bord droit aux bords droits. Un bloc s'aligne ainsi sur
	 * la carte posée sous lui, sans se coller par erreur au bord de sa voisine, à un écart de là.
	 */
	function snapsInHead() {
		if (!head) return { starts: [], ends: [] };
		const box = head.getBoundingClientRect();
		const scale = box.width / exactWidth(head) || 1;
		const lines = snapLines();
		const inHead = (/** @type {number} */ x) => (x - box.left) / scale;
		return {
			starts: [0, ...lines.starts.map(inHead)],
			ends: [exactWidth(head), ...lines.ends.map(inHead)]
		};
	}

	/**
	 * Le bord gauche ou droit d'un bloc qui tombe près d'une ligne de son côté s'y colle : la plus proche.
	 * @param {number} left
	 * @param {number} width
	 * @param {{ starts: number[], ends: number[] }} snaps
	 */
	function snapLeft(left, width, snaps) {
		const options = [
			...snaps.starts.map((line) => ({ to: line, gap: Math.abs(left - line) })),
			...snaps.ends.map((line) => ({ to: line - width, gap: Math.abs(left + width - line) }))
		].filter((option) => option.gap <= SNAP_PX);
		return options.length ? options.sort((a, b) => a.gap - b.gap)[0].to : left;
	}

	/** @param {number} left */
	// Au cent-millième : au millième, l'arrondi décalait d'un pixel un bloc aligné sur une carte.
	const share = (left) =>
		Math.round((Math.max(0, left) / exactWidth(/** @type {HTMLElement} */ (head))) * 1e5) / 1e5;

	/**
	 * En édition, un bloc se tire de gauche à droite, comme une carte. Un simple clic garde son effet :
	 * on peut toujours changer de desk ou ouvrir les réglages.
	 * @param {PointerEvent} event
	 * @param {(typeof BLOCKS)[number]} block
	 */
	function grabBlock(event, block) {
		const element = elementOf(block);
		if (!editing || !onplace || !head || !element || !wideScreen || event.button !== 0) return;
		const box = head.getBoundingClientRect();
		const scale = box.width / exactWidth(head) || 1;
		const startX = event.clientX;
		const startLeft = (element.getBoundingClientRect().left - box.left) / scale;
		const blockWidth = exactWidth(element);
		const snaps = snapsInHead();
		const held = BLOCKS.indexOf(block);
		// Le logo emmène les desks collés à lui, l'horloge la recherche collée à elle ; l'inverse non :
		// tirés seuls, les desks ou la recherche se détachent, et ne poussent leur voisin qu'au contact.
		const start = layout()?.m;
		const startLefts = start ? arrange(wantedOf(start), start) : [];
		const glued = new Set([held]);
		if (start) {
			const touching = (/** @type {number} */ i) =>
				startLefts[i + 1] - (startLefts[i] + start.widths[i]) <= start.space(i + 1) + 2;
			if (block === 'logo' && touching(0)) glued.add(1);
			if (block === 'clock' && touching(2)) glued.add(2);
		}
		let dragging = false;
		const move = (/** @type {PointerEvent} */ moved) => {
			const dx = (moved.clientX - startX) / scale;
			if (!dragging && Math.abs(dx) < DRAG_PX) return;
			if (!dragging) {
				dragging = true;
				moving = block;
			}
			moved.preventDefault();
			// Le bloc tiré pousse ses voisins : eux aussi gardent la place où il les a mis.
			const m = measure();
			if (!m) return;
			const shift = snapLeft(startLeft + dx, blockWidth, snaps) - startLeft;
			/** @type {Record<number, number>} */
			const forced = {};
			for (const i of glued) forced[i] = startLefts[i] + shift;
			const wanted = wantedOf(m, forced);
			const lefts = arrange(wanted, m, held);
			// Un voisin qui suit garde sa place automatique ; ceux qu'on a déplacés ou poussés en prennent une.
			BLOCKS.forEach((name, i) => {
				if (glued.has(i) || Math.abs(lefts[i] - wanted[i]) > 0.5) onplace?.(name, share(lefts[i]));
			});
		};
		const stop = () => {
			removeEventListener('pointermove', move);
			removeEventListener('pointerup', stop);
			removeEventListener('pointercancel', stop);
			if (!dragging) return;
			moving = null;
			// Le bloc a été tiré : le clic qui suit aussitôt le lâcher ne déclenche pas son bouton. Il
			// arrive dans la même tâche que le lâcher ; passé ce moment, plus rien n'est intercepté.
			const swallow = (/** @type {MouseEvent} */ click) => click.stopPropagation();
			addEventListener('click', swallow, { capture: true, once: true });
			setTimeout(() => removeEventListener('click', swallow, { capture: true }));
		};
		addEventListener('pointermove', move);
		addEventListener('pointerup', stop);
		addEventListener('pointercancel', stop);
	}

	/**
	 * Au clavier : d'un repère au suivant, Suppr pour la place automatique.
	 * @param {KeyboardEvent} event
	 * @param {(typeof BLOCKS)[number]} block
	 */
	function keyBlock(event, block) {
		const element = elementOf(block);
		if (!head || !element || !onplace || event.target !== event.currentTarget) return;
		if (event.key === 'Delete' || event.key === 'Backspace') {
			event.preventDefault();
			onplace(block, null);
			return;
		}
		const step = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
		if (!step) return;
		event.preventDefault();
		const box = head.getBoundingClientRect();
		const scale = box.width / exactWidth(head) || 1;
		const left = (element.getBoundingClientRect().left - box.left) / scale;
		const width = exactWidth(element);
		// Les places où le bloc peut se caler, par son bord gauche ou son bord droit.
		const snaps = snapsInHead();
		const stops = [...snaps.starts, ...snaps.ends.map((line) => line - width)].sort(
			(a, b) => a - b
		);
		const next =
			step > 0
				? (stops.find((line) => line > left + 1) ?? left + STEP_PX)
				: ([...stops].reverse().find((line) => line < left - 1) ?? left - STEP_PX);
		onplace(block, share(next));
	}

	/**
	 * Ce qu'un bloc reçoit en édition : il se tire, se règle au clavier, et se signale comme tel.
	 * @param {(typeof BLOCKS)[number]} block
	 */
	const blockProps = (block) =>
		editing && onplace && wideScreen
			? {
					tabindex: 0,
					role: 'group',
					'aria-label': t(
						'{block} : glisse horizontalement, ou utilise les flèches gauche/droite pour passer d’un repère à l’autre ; Suppr pour réinitialiser la position.',
						{ block: BLOCK_NAMES[block] }
					),
					onpointerdown: (/** @type {PointerEvent} */ event) => grabBlock(event, block),
					onkeydown: (/** @type {KeyboardEvent} */ event) => keyBlock(event, block)
				}
			: {};

	/** En édition sur grand écran, l'en-tête se règle : ses blocs se tirent. */
	const arranging = $derived(editing && !!onplace && wideScreen);

	let deskRoom = $state(0);
	/** @param {(typeof BLOCKS)[number]} block */
	const marginOf = (block) => (margins ? `margin-left:${margins[block]}px` : '');

	const GLYPHS = '!<>-_/[]{}=+*^?#01ABCDEFXYZ';
	const COLORS = ['var(--acc)', 'var(--sec)', 'var(--color-pink)', 'var(--color-cyan)'];
	const BIT_MS = 170;

	/** @type {{ id: number, x: number, y: number, color: string, text: string, width: number }[]} */
	let bits = $state([]);

	// Quelques traits et symboles au hasard, à un rythme imprévisible, autour du logo.
	$effect(() => {
		const level = artifacts;
		const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
		if (!animations || reduced || level <= 0) return;

		let next = 0;
		/** @type {ReturnType<typeof setTimeout>} */
		let timer;
		const pause = () => (Math.random() + 0.25) * (6000 * (1 - level / 100) + 300);

		function burst() {
			const count = 1 + Math.floor(Math.random() * 3);
			const fresh = Array.from({ length: count }, () => {
				const isBar = Math.random() < 0.4;
				return {
					id: next++,
					x: Math.random() * 100,
					y: Math.random() * 3.6 - 0.6,
					color: COLORS[Math.floor(Math.random() * COLORS.length)],
					text: isBar ? '' : GLYPHS[Math.floor(Math.random() * GLYPHS.length)],
					width: isBar ? 1 + Math.random() * 3 : 0
				};
			});
			bits = [...bits, ...fresh];
			setTimeout(() => {
				bits = bits.filter((bit) => !fresh.some((f) => f.id === bit.id));
			}, BIT_MS);
			timer = setTimeout(burst, pause());
		}
		timer = setTimeout(burst, pause());
		return () => {
			clearTimeout(timer);
			bits = [];
		};
	});

	const GLITCH_MS = 420;
	/** @type {HTMLElement | undefined} */
	let logoBlock = $state();

	// Rafales à intervalles irréguliers : environ toutes les 4,6 s au niveau 50.
	$effect(() => {
		const level = logoGlitch;
		const block = logoBlock;
		const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
		if (!block || !animations || reduced || level <= 0) return;

		/** @type {ReturnType<typeof setTimeout>} */
		let timer;
		function schedule() {
			timer = setTimeout(
				() => {
					block?.classList.add('burst');
					setTimeout(() => block?.classList.remove('burst'), GLITCH_MS);
					schedule();
				},
				(230000 / level) * (0.6 + Math.random() * 0.8)
			);
		}
		schedule();
		return () => clearTimeout(timer);
	});

	/** @type {string | null} */
	let decoded = $state(null);
	/** Le titre mot à mot : chacun garde la largeur de son texte final sous les lettres au hasard qui le décodent. */
	const words = $derived.by(() => {
		const drawn = (decoded ?? title).split(/(\s+)/);
		return title.split(/(\s+)/).map((text, i) => ({ text, drawn: drawn[i] ?? text }));
	});
	/** @type {string | null} */
	let clock = $state(null);
	let date = $state('');

	/** La face affichée : le titre de l'utilisateur ou le logo, à la même place. */
	let face = $state(/** @type {'title' | 'logo'} */ ('title'));
	/** Le changement de face tombe au cœur de la coupure, quand le bloc est le plus déchiré. */
	const SWAP_AT_MS = 190;

	// Le titre et le logo se relaient : le titre reste plus longtemps, c'est le nom de l'utilisateur.
	// Une coupure de signal fait le relais (sans glitchs, un simple changement), et le titre se
	// décode à chaque retour. Sans animation, ou sans durée pour le badge, le titre reste seul.
	$effect(() => {
		const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const block = logoBlock;
		// La salutation d'abord : à son départ, le titre se décode, puis le relais commence.
		if (!animations || reduced || !block || greet) return;
		const text = title;
		const tear = logoGlitch > 0;
		const titleMs = titleSeconds * 1000;
		const logoMs = badgeSeconds * 1000;
		// Les retours du titre se décodent un peu plus vite que sa première apparition.
		const decodeFor = (/** @type {number} */ ms) =>
			ms > 0 ? decode(text, ms, (value) => (decoded = value)) : () => {};
		let stop = decodeFor(decodeMs);
		// Chaque minuteur quitte l'ensemble en se déclenchant : la boucle tourne des jours sans rien accumuler.
		/** @type {Set<ReturnType<typeof setTimeout>>} */
		const timers = new Set();
		const later = (/** @type {() => void} */ fn, /** @type {number} */ ms) => {
			const id = setTimeout(() => {
				timers.delete(id);
				fn();
			}, ms);
			timers.add(id);
		};

		/** @param {'title' | 'logo'} next */
		function swap(next) {
			const show = () => {
				face = next;
				if (next === 'title') {
					stop();
					stop = decodeFor(Math.round(decodeMs * 0.78));
				}
			};
			if (tear) {
				block?.classList.add('burst');
				later(show, SWAP_AT_MS);
				later(() => block?.classList.remove('burst'), GLITCH_MS);
			} else {
				show();
			}
			later(() => swap(next === 'title' ? 'logo' : 'title'), next === 'title' ? titleMs : logoMs);
		}
		if (logoMs > 0) later(() => swap('logo'), titleMs);

		return () => {
			timers.forEach(clearTimeout);
			timers.clear();
			stop();
			decoded = null;
			face = 'title';
			block.classList.remove('burst');
		};
	});

	/**
	 * La salutation (réglage `greeting`) : au chargement, elle tient la place du titre quelques secondes,
	 * se décode, puis repart dans une coupure de signal (un fondu sans animation). Posée dès le rendu
	 * serveur, vide, pour que le titre ne clignote pas avant elle ; l'heure est celle du navigateur.
	 * @type {{ word: string, line: string } | null}
	 */
	// svelte-ignore state_referenced_locally
	let greet = $state(greeting === null ? null : { word: '', line: '' });
	let greetWord = $state('');
	let greetFading = $state(false);
	/** Une salutation plus large que le titre rétrécit, au lieu de pousser les desks. */
	let greetFit = $state(1);
	let greetReady = false;
	/** @type {HTMLElement | undefined} */
	let greetText = $state();
	/** Sur mobile (<= 640 px), le titre rétrécit pour tenir dans sa case sans jamais être coupé. */
	let titleFit = $state(1);
	/** @type {HTMLElement | undefined} */
	let titleEl = $state();
	const TITLE_FIT_MIN = 0.56;

	function fitMobileTitle() {
		if (!identityBox || !titleEl) return;
		if (typeof window === 'undefined' || window.innerWidth > 640) {
			if (titleFit !== 1) titleFit = 1;
			return;
		}
		const avail = identityBox.clientWidth;
		if (avail <= 0) return;
		// Mesure le <span> intérieur (largeur réelle du texte, jamais gonflée à clientWidth ni brouillée par un overflow).
		const inner = /** @type {HTMLElement | null} */ (titleEl.firstElementChild);
		const measuredW = inner ? inner.getBoundingClientRect().width : titleEl.scrollWidth;
		if (measuredW > 0) {
			const natural = measuredW / Math.max(0.1, titleFit);
			const next = natural > avail ? Math.max(TITLE_FIT_MIN, (avail - 2) / natural) : 1;
			const rounded = Math.round(next * 100) / 100;
			if (Math.abs(rounded - titleFit) > 0.02) titleFit = rounded;
		}
		if (greetReady && greetText && greetText.scrollWidth > avail) {
			const gNext = Math.max(0.45, greetFit * ((avail - 2) / greetText.scrollWidth));
			greetFit = Math.round(gNext * 100) / 100;
		}
	}

	$effect(() => {
		void [title, greetWord];
		if (!identityBox || typeof ResizeObserver === 'undefined') return;
		fitMobileTitle();
		const ro = new ResizeObserver(fitMobileTitle);
		ro.observe(identityBox);
		return () => ro.disconnect();
	});
	const GREET_HOLD_MS = 3500;
	/** Sous ce rapport à la taille du titre, la phrase passe sur deux lignes… */
	const TWO_LINES_BELOW = 0.7;
	/** …à cette taille au plus : deux lignes tiennent dans la hauteur du titre et de sa version. */
	const TWO_LINES_MAX = 0.8;
	/** @param {number} hour @param {string} name */
	const greetingWord = (hour, name) =>
		hour < 5
			? t('NUIT BLANCHE, {name} ?', { name })
			: hour < 12
				? t('BONJOUR, {name}', { name })
				: hour < 18
					? t('BON APRÈM, {name}', { name })
					: t('BONSOIR, {name}', { name });

	onMount(() => {
		if (greeting === null) return;
		if (editing) {
			greet = null;
			return;
		}
		let word = greetingWord(new Date().getHours(), (greeting || 'choom').toUpperCase());
		greet = { word, line: t('> connexion établie') };
		const moving = animations && !matchMedia('(prefers-reduced-motion: reduce)').matches;
		/** @type {ReturnType<typeof setTimeout>[]} */
		const timers = [];
		const later = (/** @type {() => void} */ fn, /** @type {number} */ ms) =>
			timers.push(setTimeout(fn, ms));
		greetWord = word;
		let stop = () => {};
		/** La taille qui tient dans la case du titre, où la phrase est bornée : ni coupée, ni sur les desks. */
		const fitNow = () =>
			greetText ? Math.min(1, greetText.clientWidth / Math.max(1, greetText.scrollWidth)) : 1;
		const start = () => {
			if (moving && decodeMs > 0) stop = decode(word, decodeMs, (value) => (greetWord = value));
		};
		// Mesurée sur la phrase finale, avant que le décodage ne la brouille.
		later(() => {
			const fit = fitNow();
			// Trop serrée sur une ligne : « BONSOIR, » au-dessus du nom, en grand, à la place du titre et de
			// sa ligne de version.
			if (fit < TWO_LINES_BELOW && word.includes(', ')) {
				word = word.replace(', ', ',\n');
				greetWord = word;
				greet = { word, line: '' };
				later(() => {
					greetFit = Math.min(TWO_LINES_MAX, fitNow());
					greetReady = true;
					start();
				}, 0);
				return;
			}
			greetFit = fit;
			greetReady = true;
			start();
		}, 0);
		const leave = () => {
			if (moving && logoGlitch > 0 && logoBlock) {
				logoBlock.classList.add('burst');
				later(() => (greet = null), SWAP_AT_MS);
				later(() => logoBlock?.classList.remove('burst'), GLITCH_MS);
			} else {
				greetFading = true;
				later(() => (greet = null), 400);
			}
		};
		later(leave, (moving ? decodeMs : 0) + GREET_HOLD_MS);
		return () => {
			timers.forEach(clearTimeout);
			stop();
		};
	});

	/**
	 * `/` ou Ctrl+K ouvrent la recherche, comme dans un terminal ou un éditeur. `/` ne compte pas quand
	 * on écrit déjà ailleurs : ce serait voler un caractère.
	 * @param {KeyboardEvent} event
	 */
	function jackIn(event) {
		const target = /** @type {HTMLElement | null} */ (event.target);
		const typing =
			!!target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
		const slash = event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey;
		// Le remplissage automatique et certaines extensions envoient un `keydown` sans touche.
		const commandK = event.key?.toLowerCase() === 'k' && (event.ctrlKey || event.metaKey);
		if ((slash && !typing) || commandK) {
			event.preventDefault();
			searchInput?.focus();
		}
	}

	onMount(() => {
		const tick = () => {
			const now = new Date();
			clock = now.toLocaleTimeString(locale());
			const offset = -now.getTimezoneOffset() / 60;
			const day = now.toLocaleDateString(locale(), {
				weekday: 'short',
				day: '2-digit',
				month: 'short',
				year: 'numeric'
			});
			date = `${day} · UTC${offset >= 0 ? '+' : ''}${offset}`;
		};
		tick();
		const timer = setInterval(tick, 1000);
		return () => clearInterval(timer);
	});
</script>

<svelte:window onkeydown={jackIn} />

<!-- En édition, le logo, les desks, la recherche avec les réglages, et l'horloge deviennent des blocs
     qu'on tire de gauche à droite ; ils s'aimantent aux bords de l'en-tête, du plateau et de ses cartes. -->
<header
	class="head flex flex-wrap items-center gap-x-4 gap-y-3"
	class:arranging
	class:edit-anywhere={editAnywhere}
	class:low
	class:waiting
	bind:this={head}
>
	<!-- Une ombre douce derrière le logo et l'horloge : leur texte reste lisible sur n'importe quel fond. -->
	<span class="vignette" aria-hidden="true"></span>
	<div
		class="identity head-block relative"
		class:moving={moving === 'logo'}
		style={marginOf('logo')}
		bind:this={identityBox}
		{...blockProps('logo')}
	>
		<!-- Les deux faces occupent la même case : la plus large donne sa taille, rien ne bouge au relais. -->
		<div class="logo-glitch slot" class:fading={greetFading} bind:this={logoBlock}>
			{#if greet}
				<!-- Hors du flux : plus large que le titre, elle ne déplace rien. -->
				<div
					class="face greet-face"
					class:off={greetFading}
					style="--fit:{greetFit}"
					aria-hidden="true"
				>
					<p
						class="cw-fill-text title greet-word m-0 leading-none font-bold tracking-[.16em]"
						bind:this={greetText}
					>
						{greetWord}
					</p>
					{#if greet.line}<p class="version cw-label m-0 mt-1">{greet.line}</p>{/if}
				</div>
			{/if}
			<div class="face logo-face" class:off={face !== 'logo' || !!greet} aria-hidden="true">
				{#if brand}
					<img class="brand" src={brand} alt="" />
				{:else}
					<BrandBadge />
				{/if}
			</div>
			<div
				class="face title-face min-w-0"
				class:off={face !== 'title' || (!!greet && !greetFading)}
				style="--title-fit:{titleFit}"
			>
				<h1
					bind:this={titleEl}
					class="cw-fill-text cw-clip title m-0 text-[2.2rem] leading-none font-bold tracking-[.16em]"
					aria-label={title}
					use:autoScroll={title}
				>
					<span
						>{#each words as word, i (i)}{#if word.text.trim()}<span
									class="word"
									data-text={word.text}><span>{word.drawn}</span></span
								>{:else}{word.text}{/if}{/each}</span
					>
				</h1>
				<p class="version cw-label m-0 mt-1">
					v{version}{#if host}{' · '}<span class="text-acc">{host}</span>{/if} · netrunner: {netrunner ||
						'choom'}{#if outside}{' · '}<a
							class="outside"
							href="/settings"
							title={t(
								'Accès extérieur : lecture seule (sans terminal, réglages ni modification). Pourquoi ?'
							)}>{t('extérieur')}</a
						>{/if}
				</p>
			</div>
		</div>
		<span class="bits" aria-hidden="true">
			{#each bits as bit (bit.id)}
				<span
					class="bit font-mono"
					style="left:{bit.x}%;top:{bit.y}rem;color:{bit.color};{bit.width
						? `width:${bit.width}rem;height:3px;background:${bit.color}`
						: ''}">{bit.text}</span
				>
			{/each}
		</span>
	</div>

	<!-- Chaque chaîne a son levier en mode édition : on la tire de gauche à droite, elle s'aimante aux colonnes. -->
	<div
		class="chain-slot head-block"
		class:moving={moving === 'desks'}
		bind:this={desksSlot}
		style="{marginOf('desks')};{margins ? `max-width:${deskRoom}px` : ''}"
		{...blockProps('desks')}
	>
		{@render nav?.()}
	</div>

	{#if demoLabel}<span class="demo font-mono text-micro" bind:this={demoBox}>{demoLabel}</span>{/if}

	<!-- Hors du flux sur ordinateur ; à 1180 px et moins, une case toujours réservée. -->
	<div class="alert-host" bind:this={alertHost} inert={arranging}>{@render alertButton?.()}</div>

	<div
		class="chain-slot tools-slot head-block"
		class:moving={moving === 'tools'}
		class:placed={!!margins}
		class:joined
		bind:this={toolsSlot}
		style={marginOf('tools')}
		{...blockProps('tools')}
	>
		<div class="search-chain cw-chain" class:open={searchOpen} role="search" inert={arranging}>
			<div class="search cw-chain-item" title={t('Rechercher (/ ou Ctrl+K)')}>
				<label class="contents">
					<span class="prompt" aria-hidden="true">
						<svg
							class="search-ico"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="2.1"
							stroke-linecap="round"
							stroke-linejoin="round"
						>
							<circle cx="11" cy="11" r="7" />
							<line x1="20" y1="20" x2="16.5" y2="16.5" />
						</svg>
						<kbd class="search-key font-mono">/</kbd>
					</span>
					<span class="sr-only">{t('Rechercher (/ ou Ctrl+K)')}</span>
					<input
						bind:this={searchInput}
						type="search"
						placeholder={t('jack in // recherche… (/ · Ctrl+K)')}
						class="font-mono"
						aria-label={t('Rechercher (/ ou Ctrl+K)')}
						aria-keyshortcuts="/ Control+K"
						bind:value={query}
						onfocus={() => (searchFocused = true)}
						onblur={() => (searchFocused = false)}
						onkeydown={(e) => {
							if (e.key === 'Enter') onsearch();
							if (e.key === 'Escape') {
								// Un premier Échap vide le champ, le second le replie.
								if (query) query = '';
								else e.currentTarget.blur();
							}
						}}
					/>
				</label>
				<span class="count font-mono text-micro whitespace-nowrap text-label" role="status">
					{#if searchCount !== null}{searchCount
							? t({ one: '{n} résultat', other: '{n} résultats' }, { n: searchCount })
							: t('aucun résultat')}{/if}
				</span>
			</div>
			{#if searchFocused && query.trim() && searchHits.length}
				<div class="search-hits font-mono" role="listbox" aria-label={t('Accès rapide')}>
					{#each searchHits as hit (hit.id)}
						{#if hit.href}
							<a
								class="search-hit-item"
								href={hit.href}
								target="_blank"
								rel="noopener noreferrer"
								onmousedown={(e) => e.preventDefault()}
							>
								<span class="hit-label">{hit.label}</span>
								{#if hit.sub}<span class="hit-sub">{hit.sub} ↗</span>{/if}
							</a>
						{:else}
							<button
								type="button"
								class="search-hit-item"
								onmousedown={(e) => e.preventDefault()}
								onclick={() => {
									hit.onclick?.();
									searchFocused = false;
									searchInput?.blur();
								}}
							>
								<span class="hit-label">{hit.label}</span>
								{#if hit.sub}<span class="hit-sub">{hit.sub} →</span>{/if}
							</button>
						{/if}
					{/each}
				</div>
			{/if}
		</div>

		<div class="actions cw-chain" inert={arranging}>
			{#if assistantPanel.available}
				<button
					type="button"
					class="gear cw-chain-item"
					aria-label={t('Assistant IA')}
					aria-pressed={assistantPanel.open}
					data-assistant-anchor
					onclick={() => (assistantPanel.open = !assistantPanel.open)}
				>
					<svg
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="1.8"
						aria-hidden="true"
					>
						<path d="M4 5h16v11H10l-6 4z" />
						<path d="M8 9h8M8 12h5" />
					</svg>
				</button>
			{/if}
			{#if onedit}
				<button
					type="button"
					class="gear edit cw-chain-item"
					data-coach="edit-mode"
					aria-label={t('Modifier la disposition')}
					title={editOff
						? t(
								'La disposition d’une vue en étiquettes n’est pas modifiable : elle rassemble les cartes des autres desks.'
							)
						: undefined}
					aria-pressed={editing}
					disabled={editing || editOff}
					class:off={editOff}
					onclick={onedit}
				>
					<svg
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="1.8"
						aria-hidden="true"
					>
						<path d="M4 4h7v9H4zM14 4h6v5h-6zM14 12h6v8h-6zM4 16h7v4H4z" />
					</svg>
				</button>
			{/if}
			<button
				type="button"
				class="gear cw-chain-item"
				popovertarget="appearance"
				aria-label={t('Réglages d’apparence')}
			>
				<svg
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="1.8"
					aria-hidden="true"
				>
					<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12" />
					<circle cx="16" cy="6" r="2" />
					<circle cx="10" cy="12" r="2" />
					<circle cx="18" cy="18" r="2" />
				</svg>
			</button>
		</div>
		{#if adminMode.unlocked}
			<!-- Le mode admin se voit de partout, et un clic le referme. -->
			<button
				type="button"
				class="admin"
				aria-label={t('Mode admin ouvert. LOCK : tout refermer')}
				title={t('Mode admin ouvert. LOCK : tout refermer')}
				onclick={closeAdmin}><AdminBadge compact /></button
			>
		{/if}
	</div>

	<div
		class="clock-block head-block min-w-36 text-right"
		class:moving={moving === 'clock'}
		bind:this={clockBox}
		style={marginOf('clock')}
		{...blockProps('clock')}
	>
		<!-- Le reflet du bloc titre : même grande ligne, même petite ligne, centrées sur la même hauteur. -->
		<div class="time cw-fill-text font-mono text-[2.2rem] leading-none font-medium">
			{clock ?? '--:--:--'}
		</div>
		<!-- Une ligne en flex : l'icône de la météo se centre sur le texte, sans décaler sa ligne de base. -->
		<div class="date-line cw-label mt-1 min-h-[1em]">
			{#if weather}
				<!-- La météo d'un coup d'œil, sur la ligne de la date (réglage headerWeather). -->
				<span
					class="weather"
					title={t('{name} : {message}', { name: weather.place, message: weather.label })}
					><WeatherIcon kind={weather.kind} night={weather.night} size="1.15em" /><span
						class="weather-temp">{typeof weather.temp === 'number' ? `${weather.temp}°` : '—'}</span
					></span
				><span aria-hidden="true">·</span>
			{/if}<span>{date}</span>
		</div>
	</div>
</header>

<style>
	.date-line {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: flex-end;
		gap: 0 0.45em;
	}
	.weather {
		display: inline-flex;
		align-items: center;
		gap: 0.25em;
	}
	.weather-temp {
		color: var(--acc);
	}
	.brand {
		flex: none;
		width: auto;
		max-width: 18rem;
		height: var(--badge-height);
		object-fit: contain;
		object-position: left bottom;
	}
	/* Une seule case pour deux faces, centrées l'une sur l'autre : seule l'une se voit à la fois. */
	.slot {
		display: grid;
		align-items: center;
		min-width: 0;
	}
	.face {
		grid-area: 1 / 1;
		min-width: 0;
	}
	.logo-face {
		display: flex;
		align-items: flex-end;
	}
	.slot {
		position: relative;
	}
	.greet-face {
		position: absolute;
		inset: 0 0 0 0;
		display: flex;
		flex-direction: column;
		justify-content: center;
		max-width: 100%;
		/* En largeur seulement : en hauteur, la phrase tient, et ses accents dépassent de la ligne. */
		overflow-x: clip;
		white-space: nowrap;
	}
	.greet-word {
		font-size: calc(2.2rem * var(--fit, 1));
		/* Deux lignes, quand la place manque : « BONSOIR, » au-dessus du nom. */
		white-space: pre;
		/* Le dégradé ne se peint que dans la boîte : sans cette marge, l'accent de « APRÈM » manquait. */
		margin-top: -0.25em;
		padding-top: 0.25em;
	}
	/* Sans animation, la salutation et le titre se relaient en fondu. */
	.slot.fading .face {
		transition: opacity 0.4s ease-out;
	}
	.greet-face.off {
		opacity: 0;
	}
	.logo-face.off {
		visibility: hidden;
	}
	/* Le titre caché reste lisible pour un lecteur d'écran : c'est le h1 de la page. */
	.title-face.off {
		opacity: 0;
		pointer-events: none;
	}
	/* Le texte final, invisible, donne la largeur : décoder le titre ne déplace ni les desks ni l'heure. */
	.word {
		display: inline-grid;
	}
	.word::before {
		content: attr(data-text);
		visibility: hidden;
	}
	.word::before,
	.word > span {
		grid-area: 1 / 1;
		white-space: nowrap;
	}
	.word > span {
		width: 0;
	}
	.title {
		/* Aberration rouge/cyan du logo, derrière le texte : une ombre de texte couvrirait le dégradé du thème. */
		filter: drop-shadow(2px 0 0 rgb(255 26 26 / 0.7)) drop-shadow(-2px 0 0 rgb(58 214 224 / 0.7));
	}
	/* Le badge prend la hauteur du titre et de sa ligne de version réunis : le relais ne fait rien bouger. */
	.identity {
		--badge-height: 3.5rem;
		max-width: 100%;
		min-width: 0;
	}
	/* Elle ne pousse pas la recherche hors de l'alignement : au pire, sa fin s'efface. */
	.version {
		overflow: hidden;
		letter-spacing: 0.08em;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.logo-glitch:global(.burst) {
		animation: tag-glitch 0.42s steps(1) 1;
	}
	@keyframes tag-glitch {
		0% {
			transform: none;
			filter: none;
			clip-path: none;
		}
		10% {
			transform: translate(-6px, 1px);
			filter: drop-shadow(3px 0 0 #ff1a1a) drop-shadow(-3px 0 0 #3ad6e0);
			clip-path: inset(10% 0 55% 0);
		}
		20% {
			transform: translate(5px, -2px);
			clip-path: inset(48% 0 20% 0);
		}
		30% {
			transform: translate(-3px, 0);
			clip-path: none;
			filter: drop-shadow(-2px 0 0 #ff1a1a) drop-shadow(2px 0 0 #3ad6e0);
		}
		45% {
			transform: translate(4px, 1px);
			clip-path: inset(70% 0 5% 0);
		}
		60% {
			transform: none;
			clip-path: none;
			filter: none;
		}
		75% {
			transform: translate(-2px, 0);
			filter: drop-shadow(2px 0 0 #ff1a1a);
		}
		100% {
			transform: none;
			filter: none;
			clip-path: none;
		}
	}
	.bits {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}
	.bit {
		position: absolute;
		font-size: 0.8rem;
		font-weight: 700;
		line-height: 1;
	}
	.demo {
		padding: 0.2rem 0.5rem;
		border: 1px dashed var(--color-yellow);
		color: var(--color-yellow);
		letter-spacing: 0.14em;
		white-space: nowrap;
		background: rgb(0 0 0 / 0.7);
	}
	/* Sur le fond de la page, plus sombre qu'une carte : il leur faut plus de présence. */
	.gear,
	.search {
		background: rgb(255 255 255 / 0.13);
	}
	.gear {
		justify-content: center;
		min-height: 2.2rem;
		min-width: 3.2rem;
		color: var(--acc);
	}
	.gear:hover:not(:disabled) {
		background: rgb(255 255 255 / 0.2);
	}
	.gear[aria-pressed='true'] {
		background: var(--acc-fill);
		color: #000;
	}
	.gear svg {
		width: var(--icon);
		height: var(--icon);
	}
	.gear:hover:not(:disabled) {
		color: #fff;
	}
	.gear:disabled {
		cursor: default;
	}
	/* Grisé plutôt que retiré : la chaîne des outils garde sa largeur et sa place contre les desks. */
	.gear.off svg {
		opacity: 0.3;
	}
	.actions {
		flex-wrap: nowrap;
	}
	.admin {
		flex: none;
		display: grid;
		align-items: center;
		width: 8.1rem;
		margin-left: 0.5rem;
		cursor: pointer;
	}
	.admin:hover {
		filter: brightness(1.15);
	}
	/* Une chaîne et son levier se tiennent ; sur grand écran, la chaîne des outils se range à droite
	   tant qu'on ne l'a pas placée. */
	.chain-slot {
		position: relative;
		display: flex;
		align-items: center;
		min-width: 0;
	}
	.tools-slot {
		margin-left: auto;
	}
	/* Dans sa chaîne, la recherche touche les boutons sans l'écart de l'en-tête à rattraper. */
	@media (min-width: 1181px) {
		.head {
			flex-wrap: nowrap;
		}
		.tools-slot .search-chain {
			margin-right: 0;
		}
	}
	/* En édition, chaque bloc se montre comme une carte qu'on attrape : un cadre en pointillé, un voile,
	   et le cadre s'allume quand on le tire ou qu'il a le focus. */
	.arranging .head-block {
		position: relative;
		cursor: grab;
		touch-action: pan-y;
		user-select: none;
		-webkit-user-select: none;
	}
	/* Pendant le réglage, seuls les desks restent cliquables : la recherche ne s'ouvre pas, les
	   boutons ne partent pas, tout le bloc sert à le tirer. */
	.arranging .tools-slot :global(*),
	.arranging .identity :global(*),
	.arranging .clock-block :global(*) {
		pointer-events: none;
	}
	.arranging .head-block::after {
		content: '';
		position: absolute;
		inset: -0.35rem -0.45rem;
		outline: 1px dashed var(--color-bright);
		background: rgb(255 255 255 / 0.05);
		pointer-events: none;
	}
	.arranging .head-block.moving,
	.arranging .head-block:focus-visible {
		outline: none;
		cursor: grabbing;
	}
	.arranging .head-block.moving::after,
	.arranging .head-block:focus-visible::after {
		outline: 1px solid var(--sec);
		background: color-mix(in srgb, var(--sec) 12%, transparent);
		box-shadow: 0 0 0.8rem color-mix(in srgb, var(--sec) 45%, transparent);
	}
	/* Sur grand écran, chaque bloc garde sa largeur : ce sont leurs marges qui les placent. */
	@media (min-width: 1181px) {
		.head-block {
			flex: none;
		}
		.tools-slot.placed {
			margin-left: 0;
		}
	}
	/* Tout l'en-tête se pose sur une même ligne, du badge à la date ; un trait fin le souligne, un
	   peu plus bas, pour le séparer des cartes sans coller au logo ni aux boutons. */
	.head {
		position: relative;
		z-index: 22;
		isolation: isolate;
		padding-bottom: 0.75rem;
	}
	/* Sous le contenu de l'en-tête (isolation), sur le fond : un voile sombre à chaque bout, qui s'efface
	   vers le centre. Centré en hauteur, il suit l'en-tête posé en haut comme en bas. */
	.vignette {
		position: absolute;
		inset: -1rem -1.25rem -2.5rem;
		z-index: -1;
		pointer-events: none;
		background:
			radial-gradient(ellipse 30rem 62% at 0 38%, rgb(0 0 0 / 0.7), transparent 100%),
			radial-gradient(ellipse 30rem 62% at 100% 38%, rgb(0 0 0 / 0.7), transparent 100%);
	}
	.head.low .vignette {
		inset: -2.5rem -1.25rem -1rem;
		background:
			radial-gradient(ellipse 30rem 62% at 0 62%, rgb(0 0 0 / 0.7), transparent 100%),
			radial-gradient(ellipse 30rem 62% at 100% 62%, rgb(0 0 0 / 0.7), transparent 100%);
	}
	.head::after {
		content: '';
		position: absolute;
		right: 0;
		bottom: -1px;
		left: 0;
		height: 1px;
		background: linear-gradient(
			90deg,
			transparent,
			color-mix(in srgb, var(--acc) 50%, transparent) 10%,
			color-mix(in srgb, var(--acc) 50%, transparent) 90%,
			transparent
		);
		pointer-events: none;
	}

	/* Sur un écran large, tant que le plateau n'est pas mesuré (« >_ JACK IN »), l'en-tête n'a que son logo
	   ou sa salutation : desks, boutons, horloge et trait arrivent avec le plateau. */
	.head > .head-block:not(.identity),
	.head::after {
		transition:
			opacity 0.4s ease-out,
			visibility 0.4s;
	}
	@media (min-width: 1181px) {
		.head.waiting > .head-block:not(.identity),
		.head.waiting::after {
			opacity: 0;
			visibility: hidden;
		}
	}
	/* Le tracé de l'alerte critique passe sur ce trait (AlertTab) : il s'efface le temps qu'il passe. */
	:global(.ecg-on) .head::after {
		opacity: 0;
	}

	/* En bas de l'écran, l'en-tête se retourne : le trait passe au-dessus, du côté des cartes. */
	.head.low {
		padding-top: 0.75rem;
		padding-bottom: 0;
	}
	.head.low::after {
		top: -1px;
		bottom: auto;
	}

	/* La recherche se range à droite, repliée en `>_` ; elle s'ouvre au clic, au focus, avec `/` ou
	   Ctrl+K, et reste ouverte tant qu'elle contient quelque chose. Sa largeur change d'un coup, jamais animée :
	   l'en-tête se recalculerait à chaque image. Seul son dessin se déroule (`unroll`). Base nulle : ouverte,
	   elle rétrécit avant que l'horloge passe à la ligne. */
	.search-chain {
		position: relative;
		flex: 1 1 0;
		min-width: 10rem;
		max-width: 19rem;
		margin-left: auto;
	}
	.search-hits {
		position: absolute;
		top: calc(100% + 4px);
		left: 0;
		right: 0;
		z-index: 45;
		display: flex;
		flex-direction: column;
		max-height: 16rem;
		overflow-y: auto;
		border: 1px solid var(--acc);
		background: rgb(8 8 12 / 0.96);
		box-shadow: 0 12px 28px rgb(0 0 0 / 0.78);
	}
	.search-hit-item {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.6rem;
		width: 100%;
		padding: 0.42rem 0.65rem;
		border: 0;
		border-bottom: 1px solid var(--color-line-soft);
		background: transparent;
		color: var(--color-bright);
		font: inherit;
		font-size: 0.74rem;
		text-align: left;
		text-decoration: none;
		cursor: pointer;
	}
	.search-hit-item:last-child {
		border-bottom: 0;
	}
	.search-hit-item:hover,
	.search-hit-item:focus-visible {
		background: color-mix(in srgb, var(--acc) 16%, transparent);
		color: #fff;
	}
	.hit-label {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.hit-sub {
		flex: none;
		color: var(--color-label);
		font-size: 0.66rem;
	}
	.gear.edit.off {
		opacity: 0.42;
		cursor: not-allowed;
	}
	.search {
		position: relative;
	}
	/* La recherche et les boutons ne font qu'une chaîne : même espacement, même biseau entre eux. */
	.search-chain {
		margin-right: -1rem;
	}
	@media (min-width: 1181px) {
		.alert-host {
			position: absolute;
			top: var(--al-y, 50%);
			left: var(--al-x, 0);
			z-index: 30;
			translate: -100% -50%;
		}
	}
	.actions > :first-child {
		margin-left: -0.28rem;
		padding-left: 1.05rem;
		clip-path: polygon(0.5rem 0, 100% 0, calc(100% - 0.5rem) 100%, 0 100%);
	}
	/* Collée aux desks, la recherche est un maillon de plus, biseautée à gauche ; son chevauchement est
	   déjà dans la marge du bloc. */
	.joined .search {
		--slant: 0.5rem;
		padding-left: 1.05rem;
		clip-path: polygon(0.5rem 0, 100% 0, calc(100% - 0.5rem) 100%, 0 100%);
	}
	.search-chain:not(.open) {
		flex: none;
		min-width: 3.9rem;
		max-width: 3.9rem;
	}
	.head:not(:global(.folding)) .search-chain:not(.open) .search {
		justify-content: center;
		color: var(--acc);
	}
	.search .prompt {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		color: var(--acc);
		flex: none;
	}
	.search-ico {
		width: 0.85rem;
		height: 0.85rem;
		display: block;
	}
	.search-key {
		font-size: 0.65rem;
		line-height: 1;
		padding: 0.1rem 0.25rem;
		border: 1px solid rgb(255 255 255 / 0.2);
		color: var(--color-label);
	}
	.search-chain.open .search-key {
		display: none;
	}
	/* Replié, le champ couvre tout le bouton : un clic n'importe où l'ouvre. */
	.head:not(:global(.folding)) .search-chain:not(.open) input {
		position: absolute;
		inset: 0;
		opacity: 0;
		cursor: pointer;
	}
	.head:not(:global(.folding)) .search-chain:not(.open) .count {
		display: none;
	}
	/* Un halo sombre détache le gris d'un fond clair ou animé ; sur le noir, il ne se voit pas.
	   Pas sur le logo ni l'horloge : leur texte transparent (dégradé) laisserait voir l'ombre. */
	.version,
	.date-line,
	.search {
		text-shadow:
			0 0 0.12em rgb(0 0 0 / 0.95),
			0 0 0.5em rgb(0 0 0 / 0.85);
	}
	.search {
		flex: 1;
		min-height: 2.2rem;
		color: var(--color-label);
		font-size: 0.8rem;
		letter-spacing: normal;
		cursor: text;
	}
	.search:hover,
	.search:focus-within {
		background: color-mix(in srgb, var(--acc) 14%, transparent);
	}
	.search-chain.open .search {
		background: rgb(8 8 12 / 0.84);
		backdrop-filter: blur(4px);
	}
	/* Le déroulé : le champ, toujours à sa largeur d'ouverture, se découvre selon `--unroll`. Rien n'y est étiré. */
	.head:global(.unrolling) .search {
		/* Depuis son bord réel : le compteur de résultats peut l'élargir en route. */
		--edge: calc(100% - (1 - var(--unroll)) * (var(--unfolded) - var(--folded)));
		clip-path: polygon(var(--slant, 0px) 0, var(--edge) 0, calc(var(--edge) - 0.5rem) 100%, 0 100%);
		background-color: color-mix(
			in srgb,
			rgb(8 8 12 / 0.84) calc(var(--unroll) * 100%),
			rgb(255 255 255 / 0.13)
		);
	}
	.head:global(.folding) .search {
		flex: none;
		width: var(--unfolded);
		height: var(--low);
	}
	.head:global(.folding) .search input {
		min-height: 0;
	}
	/* Le texte et la touche `/` se relaient près de la loupe, quand le champ est presque replié. */
	.head:global(.unrolling) .prompt {
		position: relative;
	}
	.head:global(.unrolling) .search-key {
		display: block;
		position: absolute;
		left: calc(100% + 0.25rem);
		opacity: calc(1 - 8 * var(--unroll));
	}
	.head:global(.unrolling) .search input {
		opacity: calc(8 * var(--unroll) - 1);
	}
	.search input {
		flex: 1;
		min-width: 0;
		width: 100%;
		border: 0;
		outline: none;
		background: transparent;
		color: var(--color-bright);
		font-size: 0.8rem;
	}
	.search input::placeholder {
		color: color-mix(in srgb, var(--color-ink) 78%, transparent);
	}
	@media (pointer: coarse) {
		.admin,
		.gear,
		.search {
			min-height: 44px;
		}
		.gear,
		.gear:hover:not(:disabled),
		.gear[aria-pressed='true'],
		.search,
		.search:hover,
		.search:focus-within {
			background-clip: padding-box;
		}
		.search input {
			align-self: stretch;
			min-height: 44px;
		}
	}
	/* Écran bas : l'en-tête reprend sa taille d'avant, chaque pixel va aux cartes. */
	@media (min-width: 1181px) and (max-height: 820px) {
		.identity {
			--badge-height: 3rem;
		}
		.title,
		.time {
			font-size: 1.75rem;
		}
		.greet-word {
			font-size: calc(1.75rem * var(--fit, 1));
		}
	}
	@media (max-width: 1180px) {
		/* Sous cette largeur, les colonnes s'empilent : la disposition se règle depuis un écran large.
		   Sur le plateau, chaque écran peut régler la sienne : le bouton reste. */
		.head:not(.edit-anywhere) .edit {
			display: none;
		}
		/* L'en-tête a déjà sa plaque sombre : pas de voile en plus. */
		.vignette {
			display: none;
		}
		/* Le soleil rétro passe derrière l'en-tête : plaque sombre pour garder le contraste. */
		.head {
			margin: -1rem -1.25rem 0;
			padding: 1rem 1.25rem;
			background: rgb(0 0 0 / 0.88);
		}
		/* Deux lignes : le titre et l'horloge, puis les desks, la recherche et les réglages. Le
		   pseudo-élément force le passage à la ligne ; sa marge négative annule l'écart qu'il ajoute. */
		.head::before {
			content: '';
			order: 1;
			flex-basis: 100%;
			margin-top: -0.75rem;
		}
		/* Sur deux lignes, chaque chaîne reprend sa place d'avant : elles se rangent elles-mêmes. */
		.chain-slot {
			display: contents;
		}
		.head :global(.desks),
		.search-chain,
		.actions,
		.admin {
			order: 2;
		}
		/* Réserve 44 px de hauteur sur la rangée 1 : aucun saut de 2 à 4 px quand la puce arrive. */
		.identity {
			min-height: 44px;
		}
		/* Le bouton d'alerte tient sa case sur la première ligne, vide ou non : ni le titre ni les
		   boutons ne bougent à son arrivée. */
		.alert-host {
			display: flex;
			flex: none;
			justify-content: flex-end;
			align-items: center;
			width: 3.25rem;
			min-height: 44px;
			margin-left: auto;
		}
		.clock-block {
			margin-left: 0;
		}
		.demo {
			order: 3;
		}
		.search-chain {
			flex: 1 1 60%;
			max-width: none;
			margin-left: auto;
		}
		.search input {
			font-size: 1rem;
		}
		/* Le champ, dessiné à sa largeur d'ouverture, ne donne pas de défilement à la page. */
		.head:global(.unrolling) {
			overflow-x: clip;
		}
		.title,
		.time {
			font-size: 1.6rem;
			letter-spacing: 0.14em;
		}
		.greet-word {
			font-size: calc(1.6rem * var(--fit, 1));
		}
		/* En bas, la plaque touche le bord du bas. */
		.head.low {
			margin: 0 -1.25rem -1rem;
			padding: 1rem 1.25rem;
		}
	}
	/* Téléphone : ni horloge (celle du téléphone suffit) ni recherche (trop peu de place pour mettre
	   quoi que ce soit en évidence). Deux lignes, pas trois : le titre avec ses boutons, puis les
	   desks. La ligne de version se tait, sauf le lien « extérieur », qui explique la visite. */
	@media (max-width: 640px) {
		.clock-block,
		.search-chain {
			display: none;
		}
		.head {
			padding-block: 0.75rem;
		}
		/* Le badge, plus bas, tient à côté des boutons ; hauteur 44 px réservée d'avance (0 px de saut). */
		.identity {
			flex: 1 1 0;
			min-width: 0;
			min-height: 44px;
			overflow: hidden;
			--badge-height: 2.5rem;
		}
		.title-face .title {
			font-size: calc(1.6rem * var(--title-fit, 1));
			white-space: nowrap;
		}
		.title-face .title > span {
			display: inline-block;
		}
		.greet-word {
			font-size: calc(clamp(0.9rem, 4.8vw, 1.35rem) * var(--fit, 1));
		}
		.version:not(:has(.outside)) {
			display: none;
		}
		.actions {
			order: 0;
			margin-left: 0;
			min-height: 44px;
			align-items: center;
		}
		/* Trop de desks pour une ligne : ils passent à la suivante, aucun ne se coupe au bord. */
		.head :global(.desks) {
			flex: 1 1 100%;
			flex-wrap: wrap;
			row-gap: 0.4rem;
		}
		.actions > :first-child {
			margin-left: 0;
		}
		/* Le badge du mode admin suit les desks : le titre garde sa ligne. */
		.head:has(.admin) :global(.desks) {
			flex-basis: calc(100% - 10rem);
		}
	}
	/* Vu de l'extérieur : un rappel discret que la page n'est qu'un affichage. */
	.outside {
		color: var(--sec);
		text-decoration: underline dotted;
		text-underline-offset: 0.2em;
	}
</style>
