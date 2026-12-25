import { CARD_SOURCES, dataKey, mobileKey, parseDataKey } from '#lib/config/instances.js';
import { SOURCES } from '#lib/sources/index.js';
import { DEFAULT_TABS, FIRST_DESK_ID, FIRST_DESK_NAME, MIN_HEIGHTS } from './types.js';

/**
 * @typedef {{ type: string, id?: string, tabs?: string[], col?: number, row?: 'bottom', span?: number, grow?: number, height?: number, beside?: boolean, x?: number, y?: number, w?: number, h?: number, sources?: string[], refresh?: number, options?: Record<string, unknown>, home?: Home }} SlotConfig
 * @typedef {{ desk: string, index: number }} Home Dans le fichier, la place d'une carte montrée par un desk en étiquettes
 * @typedef {{ cols: number, rows: number }} PlateauConfig
 * @typedef {{ columns?: string[], plateau?: PlateauConfig, widgets: SlotConfig[], mobile: string[] }} LayoutConfig
 * @typedef {{ type: string, dataKey: string, refresh: number | null, options: Record<string, any>, order: number, index: number, key: string, grow: number, height: number | null, span: number, beside: boolean, x?: number, y?: number, w?: number, h?: number, home?: Home }} Slot
 * @typedef {{ main: Slot[], bottom: Slot[], band: Slot | null, covered: boolean }} Column
 */

/**
 * Identité d'un widget dans une disposition, stable quand il change de place. Deux cartes du même
 * type se distinguent par leur `id`, par leurs sources, ou par leur fichier pour des notes.
 * @param {{ type: string, id?: string, sources?: string[], options?: Record<string, unknown> }} widget
 */
export function slotKey(widget) {
	if (widget.id) return `${widget.type}|${widget.id}`;
	if (widget.type === 'notes' && widget.options?.file) return `notes|${widget.options.file}`;
	// Deux cartes Liens sur un desk : chacune ses groupes.
	const groups = /** @type {string[] | undefined} */ (widget.options?.groups);
	if (widget.type === 'links' && groups?.length) return `links|${groups.join('+')}`;
	return dataKey(widget.type, widget.sources);
}

/**
 * Les desks de la config, le premier d'abord. Une config sans `desks` en a un seul.
 * @param {any} layouts `layouts` de la config
 * @param {{ name: string, kind: string }[]} [instances] Les sources : un desk en étiquettes ajoute une
 *   carte pour chacune qu'aucune carte ne lit.
 * @param {unknown[]} [bookmarks] Les favoris : un desk en étiquettes a sa carte Liens, s'il y en a.
 * @returns {{ id: string, name: string, desktop: { columns?: string[], plateau?: PlateauConfig, widgets: SlotConfig[], screens?: { plateau: PlateauConfig, widgets: SlotConfig[] }[] }, wide: { columns?: string[], plateau?: PlateauConfig, widgets: SlotConfig[] } | null, mobile: string[] | null, labels: { group?: string, pinned?: string[] } | null, own?: number }[]}
 */
export function toDesks(layouts, instances = [], bookmarks = []) {
	/** @param {any} layout */
	const plain = (layout) =>
		layout.plateau
			? {
					plateau: layout.plateau,
					widgets: layout.widgets,
					...(layout.screens?.length ? { screens: layout.screens } : {})
				}
			: { columns: layout.columns, widgets: layout.widgets };
	const desks = [
		{
			id: FIRST_DESK_ID,
			name: layouts.desktop.name ?? FIRST_DESK_NAME,
			desktop: plain(layouts.desktop),
			wide: layouts.wide ? plain(layouts.wide) : null,
			// Son ordre sur téléphone ; absent : l'ordre commun.
			mobile: layouts.desktop.mobile ?? null,
			labels: null
		},
		...(layouts.desks ?? []).map((/** @type {any} */ desk, /** @type {number} */ i) => ({
			id: desk.id ?? `desk-${i + 2}`,
			name: desk.name,
			desktop: plain(desk),
			wide: desk.wide ? plain(desk.wide) : null,
			mobile: desk.mobile ?? null,
			labels: desk.labels ?? null
		}))
	];
	// Un desk en étiquettes montre les cartes des autres desks, une fois chacune, après les siennes : celles qu'on
	// a réglées depuis lui et qui n'avaient de place nulle part (`own`, leur nombre).
	const others = desks.filter((desk) => !desk.labels);
	return desks.map((desk) => {
		if (!desk.labels) return desk;
		const placed = labelledCards([desk, ...others]);
		const shown = [...placed, ...unshownCards(placed, instances)];
		return {
			...desk,
			desktop: { columns: ['1fr'], widgets: [...shown, ...homeCards(shown, bookmarks)] },
			wide: null,
			own: desk.desktop.widgets?.length ?? 0
		};
	});
}

/**
 * Les cartes de la vue en étiquettes : celles des desks, dans leur ordre, une fois chacune ; les onglets d'une
 * carte à onglets deviennent des cartes. Leur place sur le plateau ne compte plus, celle du fichier si : un
 * réglage fait depuis la vue s'écrit là (`home`). Un onglet n'en a pas, ni réglages : la même carte posée ailleurs
 * l'emporte.
 * @param {{ id: string, desktop: { widgets: SlotConfig[] } }[]} desks
 * @returns {SlotConfig[]}
 */
export function labelledCards(desks) {
	/** @type {Map<string, SlotConfig>} */
	const cards = new Map();
	for (const desk of desks) {
		for (const [index, widget] of (desk.desktop.widgets ?? []).entries()) {
			const tabs = widget.type === 'tabs';
			const items = tabs
				? (widget.tabs?.length ? widget.tabs : DEFAULT_TABS).map((key) => parseDataKey(key))
				: [widget];
			for (const item of items) {
				const { type, id, sources, refresh, options } = /** @type {SlotConfig} */ (item);
				/** @type {SlotConfig} */
				const card = {
					type,
					...(id ? { id } : {}),
					...(sources?.length ? { sources } : {}),
					...(refresh ? { refresh } : {}),
					...(options ? { options } : {}),
					...(tabs ? {} : { home: { desk: desk.id, index } }),
					col: 1
				};
				const key = slotKey(card);
				const known = cards.get(key);
				if (!known || (!known.home && card.home)) cards.set(key, card);
			}
		}
	}
	return [...cards.values()];
}

/** Les cartes qu'on n'ajoute pas d'office : une carte générée sans ses champs ne montre rien. */
export const NOT_AUTO = new Set(['api']);

/**
 * Une carte pour chaque source qu'aucune carte ne lit, pour que la vue en étiquettes montre tout : la
 * première carte de sa fiche, sur cette source. Une carte lit la source qu'elle nomme, sinon
 * la première déclarée de chaque service qu'elle accepte.
 * @param {SlotConfig[]} cards
 * @param {{ name: string, kind: string }[]} instances
 * @returns {SlotConfig[]}
 */
export function unshownCards(cards, instances) {
	const read = new Set(
		cards.flatMap((card) => {
			const role = CARD_SOURCES[card.type];
			if (!role) return [];
			if (card.sources?.length) return card.sources;
			const first = role.kinds
				.map((kind) => instances.find((instance) => instance.kind === kind)?.name)
				.filter(Boolean);
			return role.mode === 'many' ? first : first.slice(0, 1);
		})
	);
	return instances.flatMap(({ name, kind }) => {
		if (read.has(name)) return [];
		const type = SOURCES.find((source) => source.id === kind)?.cards?.find(
			(card) => CARD_SOURCES[card] && !NOT_AUTO.has(card)
		);
		return type ? [{ type, sources: [name], col: 1 }] : [];
	});
}

/**
 * L'accueil d'un desk en étiquettes, sans rien poser : Liens s'il y a des favoris, Notes s'il n'a pas de
 * météo. Ajoutées comme les cartes des sources, la roue crantée de la page les retire (`labels.hide`).
 * @param {SlotConfig[]} cards
 * @param {unknown[]} bookmarks
 * @returns {SlotConfig[]}
 */
export function homeCards(cards, bookmarks) {
	const has = (/** @type {string} */ type) => cards.some((card) => card.type === type);
	return [
		...(!has('services') ? [{ type: 'services', col: 1 }] : []),
		...(bookmarks.length && !has('links') ? [{ type: 'links', col: 1 }] : []),
		...(!has('weather') && !has('notes') ? [{ type: 'notes', col: 1 }] : [])
	];
}

/**
 * Les options de la première carte d'un type qui en porte, sur tous les desks, leurs écrans et leurs
 * dispositions larges : une carte Alertes posée ailleurs que sur le premier desk compte aussi.
 * @param {any} layouts `layouts` de la config
 * @param {string} type
 * @returns {Record<string, any>}
 */
export function firstOptions(layouts, type) {
	const slots = toDesks(layouts).flatMap(({ desktop, wide }) =>
		[desktop, ...(desktop.screens ?? []), ...(wide ? [wide] : [])].flatMap(
			(layout) => layout.widgets
		)
	);
	return slots.find((slot) => slot.type === type && slot.options)?.options ?? {};
}

/**
 * Clés de données des cartes affichées quelque part : sur tous les desks, onglets compris.
 * @param {ReturnType<typeof toDesks>} desks
 * @param {import('#lib/theme/appearance.js').Appearance} appearance
 * @returns {string[]}
 */
export function placedTypes(desks, appearance) {
	// Toutes les dispositions d'un desk, écrans compris : chacune peut être celle qui s'affiche.
	const layouts = desks.flatMap((desk) => [
		desk.desktop,
		...(desk.desktop.screens ?? []),
		...(desk.wide ? [desk.wide] : [])
	]);
	return layouts.flatMap((layout) =>
		resolveLayout({ ...layout, mobile: [] }, appearance)
			.flatMap((column) => [
				...column.main,
				...column.bottom,
				...(column.band ? [column.band] : [])
			])
			.flatMap((slot) => (slot.type === 'tabs' ? slot.options.tabs : [slot.dataKey]))
	);
}

/**
 * Ce qu'un desk affiche, en clés de données : ses cartes, et tous les onglets de ses cartes à onglets.
 * @param {{ widgets: { type: string, tabs?: string[], sources?: string[] }[] }} layout
 * @returns {string[]}
 */
export function visibleTypes(layout) {
	return [
		...new Set(
			layout.widgets.flatMap((widget) =>
				widget.type === 'tabs'
					? widget.tabs?.length
						? widget.tabs
						: DEFAULT_TABS
					: [dataKey(widget.type, widget.sources)]
			)
		)
	];
}

/**
 * La part d'une carte Caméras parmi celles du desk. `taken` : les caméras que d'autres cartes nomment.
 * `rest` : cette carte ne nomme rien et montre ce qui reste ; une deuxième carte vide attend son choix.
 * @param {{ type: string, options?: Record<string, any> }[]} widgets
 * @param {number} index
 */
export function cameraShare(widgets, index) {
	const named = (/** @type {any} */ widget) =>
		widget.type === 'cameras' && Array.isArray(widget.options?.cams) && widget.options.cams.length;
	const taken = widgets.flatMap((widget, i) =>
		i !== index && named(widget) ? /** @type {string[]} */ (widget.options?.cams) : []
	);
	const firstOpen = widgets.findIndex((widget) => widget.type === 'cameras' && !named(widget));
	return { taken, rest: !named(widgets[index]) && firstOpen === index };
}

/** Les cartes qui montrent des logos de service. */
const LOGO_CARDS = new Set(['services', 'flow', 'topology', 'guests', 'links']);

/**
 * Applique les réglages à une disposition : options des cartes, ordre d'empilement sur mobile.
 * @param {LayoutConfig} layout
 * @param {import('#lib/theme/appearance.js').Appearance} appearance
 * @returns {Column[]}
 */
export function resolveLayout(layout, appearance) {
	const {
		servicesXl,
		serviceSize,
		serviceGroupBy,
		serviceCompactPods,
		serviceUsage,
		serviceUsageBar,
		serviceSort,
		serviceLogos,
		metricStyle,
		cpuView,
		ramView,
		nodeStacked,
		trafficRange,
		terminalHide
	} = appearance;

	// Une disposition en plateau se lit comme une seule colonne, de haut en bas puis de gauche à
	// droite : c'est l'ordre du téléphone, et celui de l'ancien rendu.
	/** @type {Column[]} */
	const columns = (layout.plateau ? ['1fr'] : (layout.columns ?? ['1fr'])).map(() => ({
		main: [],
		bottom: [],
		band: null,
		covered: false
	}));
	const entries = [...layout.widgets.entries()];
	if (layout.plateau)
		entries.sort(([, a], [, b]) => (a.y ?? 0) - (b.y ?? 0) || (a.x ?? 0) - (b.x ?? 0));

	// Deux cartes identiques écrites à la main dans le YAML : la seconde prend son rang dans sa clé,
	// sans quoi le rendu plante (clé en double).
	const seen = new Set();
	for (const [index, slot] of entries) {
		const { type } = slot;
		/** @type {Record<string, any>} */
		const options = { ...slot.options };

		if (type === 'tabs') {
			options.tabs = slot.tabs?.length ? slot.tabs : DEFAULT_TABS;
			options.inner = {
				traffic: { range: trafficRange },
				flow: { logos: serviceLogos },
				topology: { logos: serviceLogos },
				links: { logos: serviceLogos }
			};
		}
		const rawServiceSize = serviceSize === 'sm' && servicesXl ? 'lg' : serviceSize;
		const resolvedSize = rawServiceSize === 'md' ? 'lg' : rawServiceSize;
		const rawDeskSize =
			layout.widgets.find((item) => item.type === 'services')?.options?.size ?? resolvedSize;
		const deskServicesSize = rawDeskSize === 'md' ? 'lg' : rawDeskSize;
		if (type === 'services') {
			const raw = options.size ?? resolvedSize;
			options.size = raw === 'md' ? 'lg' : raw;
			options.xl = options.size === 'lg';
			options.groupBy ??= serviceGroupBy;
			options.compactPods ??= serviceCompactPods;
			options.usage ??= serviceUsage;
			options.usageBar ??= serviceUsageBar;
			options.sort ??= serviceSort;
		}
		if (type === 'node') {
			// Les vues du réglage, sauf si la carte nomme les siennes (sa roue crantée les écrit).
			options.chart = (options.metrics ?? metricStyle) === 'chart';
			options.cpu ??= cpuView;
			options.ram ??= ramView;
			options.stacked ??= nodeStacked;
		}
		if (LOGO_CARDS.has(type)) options.logos = serviceLogos;
		if (type === 'traffic') options.range = trafficRange;
		if (type === 'terminal') options.hide = terminalHide;
		// Plusieurs cartes Caméras : chacune montre celles qu'elle nomme ; la première qui n'en nomme
		// aucune montre les autres, jamais deux fois la même caméra.
		if (type === 'cameras') Object.assign(options, cameraShare(layout.widgets, index));
		// Services agrandis sur ce desk : les compteurs cèdent de la hauteur.
		if (type === 'counters') options.compact = deskServicesSize === 'lg';

		// Une carte qui nomme sa source a sa place à elle ; sinon, celle de son type.
		const own = layout.mobile.indexOf(mobileKey(slot));
		const position = own === -1 ? layout.mobile.indexOf(type) : own;
		const order = position === -1 ? layout.mobile.length : position;
		const column = layout.plateau ? columns[0] : columns[(slot.col ?? 1) - 1];
		if (!column) continue;
		const resolved = {
			type,
			// Où la carte prend ses données : son type, et ses sources si elle en choisit.
			dataKey: dataKey(type, slot.sources),
			// Son rythme à elle, choisi dans sa roue crantée ; sinon celui de son type.
			refresh: slot.refresh ?? null,
			options,
			order,
			index,
			key: seen.has(slotKey(slot)) ? `${slotKey(slot)}#${index}` : slotKey(slot),
			grow: slot.grow ?? 1,
			// Le minimum vaut aussi pour un YAML écrit à la main.
			height: slot.height
				? Math.max(slot.height, /** @type {Record<string, number>} */ (MIN_HEIGHTS)[type] ?? 1)
				: null,
			span: 1,
			beside: Boolean(slot.beside),
			...(slot.home ? { home: slot.home } : {}),
			...(layout.plateau ? { x: slot.x, y: slot.y, w: slot.w, h: slot.h } : {})
		};
		seen.add(resolved.key);
		if (layout.plateau) {
			column.main.push(resolved);
			continue;
		}
		const start = (slot.col ?? 1) - 1;
		const end = start + (slot.span ?? 1);
		const range = columns.slice(start, end);
		// Une carte étalée prend le bas de ses colonnes, si elles sont là et encore libres.
		if (
			(slot.span ?? 1) > 1 &&
			range.length === slot.span &&
			range.every((other) => !other.covered && !other.bottom.length)
		) {
			column.band = { ...resolved, span: range.length };
			for (const other of range) other.covered = true;
		} else {
			(slot.row === 'bottom' ? column.bottom : column.main).push(resolved);
		}
	}
	return columns;
}

/**
 * Pose un desk entier sous la barre d'édition : échelle et position, centré dans la place qui reste.
 * Jamais plus grand que nature.
 * @param {{ width: number, height: number }} sheet Taille du desk, sans échelle.
 * @param {{ width: number, height: number }} screen
 * @param {number} bar Hauteur de la barre.
 * @param {number} margin
 * @param {number} [aside] La largeur prise à droite par un panneau ouvert (la bibliothèque) : le desk
 *   se pose à sa gauche, sans descendre sous `ASIDE_MIN_SCALE` ; au-delà, le panneau en couvre un bord.
 */
export function fitSheet(sheet, screen, bar, margin, aside = 0) {
	/** @param {number} width */
	const fit = (width) =>
		Math.min(
			1,
			(width - margin * 2) / sheet.width,
			(screen.height - bar - margin * 2) / sheet.height
		);
	const whole = fit(screen.width);
	const scale = aside
		? Math.max(fit(screen.width - aside), Math.min(whole, ASIDE_MIN_SCALE))
		: whole;
	const width = aside ? screen.width - aside : screen.width;
	return {
		scale,
		x: Math.max(aside ? margin : 0, (width - sheet.width * scale) / 2),
		y: bar + (screen.height - bar - sheet.height * scale) / 2
	};
}

/** Sous cette échelle, les cartes d'un desk réduit à côté de la bibliothèque ne se liraient plus. */
export const ASIDE_MIN_SCALE = 0.7;
