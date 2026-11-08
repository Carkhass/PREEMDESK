import { dataKey } from '#lib/config/instances.js';
import { DEFAULT_TABS, FIRST_DESK_ID, FIRST_DESK_NAME, MIN_HEIGHTS } from './types.js';

/**
 * @typedef {{ type: string, id?: string, tabs?: string[], col?: number, row?: 'bottom', span?: number, grow?: number, height?: number, beside?: boolean, x?: number, y?: number, w?: number, h?: number, sources?: string[], options?: Record<string, unknown> }} SlotConfig
 * @typedef {{ cols: number, rows: number, guides?: number[] }} PlateauConfig
 * @typedef {{ columns?: string[], plateau?: PlateauConfig, widgets: SlotConfig[], mobile: string[] }} LayoutConfig
 * @typedef {{ type: string, dataKey: string, options: Record<string, any>, order: number, index: number, key: string, grow: number, height: number | null, span: number, beside: boolean, x?: number, y?: number, w?: number, h?: number }} Slot
 * @typedef {{ main: Slot[], bottom: Slot[], band: Slot | null, covered: boolean }} Column
 */

/**
 * Identité d'un widget dans une disposition, stable quand il change de place. Deux cartes du même
 * type se distinguent par leur `id`, ou par leurs sources.
 * @param {{ type: string, id?: string, sources?: string[] }} widget
 */
export function slotKey(widget) {
	return widget.id ? `${widget.type}|${widget.id}` : dataKey(widget.type, widget.sources);
}

/**
 * Regroupe les cartes d'une colonne en rangées : une carte `beside` rejoint la précédente.
 * @template {{ beside?: boolean }} T
 * @param {T[]} slots
 * @returns {T[][]}
 */
export function groupRows(slots) {
	/** @type {T[][]} */
	const rows = [];
	for (const slot of slots) {
		if (slot.beside && rows.length) rows[rows.length - 1].push(slot);
		else rows.push([slot]);
	}
	return rows;
}

/**
 * Les desks de la config, le premier d'abord. Une config sans `desks` en a un seul.
 * @param {any} layouts `layouts` de la config
 * @returns {{ id: string, name: string, desktop: { columns?: string[], plateau?: PlateauConfig, widgets: SlotConfig[], screens?: { plateau: PlateauConfig, widgets: SlotConfig[] }[] }, wide: { columns?: string[], plateau?: PlateauConfig, widgets: SlotConfig[] } | null }[]}
 */
export function toDesks(layouts) {
	/** @param {any} layout */
	const plain = (layout) =>
		layout.plateau
			? {
					plateau: layout.plateau,
					widgets: layout.widgets,
					...(layout.screens?.length ? { screens: layout.screens } : {})
				}
			: { columns: layout.columns, widgets: layout.widgets };
	return [
		{
			id: FIRST_DESK_ID,
			name: layouts.desktop.name ?? FIRST_DESK_NAME,
			desktop: plain(layouts.desktop),
			wide: layouts.wide ? plain(layouts.wide) : null
		},
		...(layouts.desks ?? []).map((/** @type {any} */ desk, /** @type {number} */ i) => ({
			id: desk.id ?? `desk-${i + 2}`,
			name: desk.name,
			desktop: plain(desk),
			wide: desk.wide ? plain(desk.wide) : null
		}))
	];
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
 * Colonnes CSS : une colonne `1fr` peut rétrécir sous la largeur de son contenu.
 * @param {string[]} columns
 */
export function gridColumns(columns = ['1fr']) {
	return columns.map((column) => (column === '1fr' ? 'minmax(0, 1fr)' : column)).join(' ');
}

/**
 * Applique les réglages à une disposition : options des cartes, ordre d'empilement sur mobile.
 * @param {LayoutConfig} layout
 * @param {import('#lib/theme/appearance.js').Appearance} appearance
 * @returns {Column[]}
 */
export function resolveLayout(layout, appearance) {
	const { servicesXl, serviceSort, metricStyle, trafficRange, terminalHide } = appearance;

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

	for (const [index, slot] of entries) {
		const { type } = slot;
		/** @type {Record<string, any>} */
		const options = { ...slot.options };

		if (type === 'tabs') {
			options.tabs = slot.tabs?.length ? slot.tabs : DEFAULT_TABS;
			options.inner = { traffic: { range: trafficRange } };
		}
		if (type === 'services') {
			options.xl = servicesXl;
			options.sort = serviceSort;
		}
		if (type === 'node') options.chart = metricStyle === 'chart';
		if (type === 'traffic') options.range = trafficRange;
		if (type === 'terminal') options.hide = terminalHide;
		// Services agrandis : les compteurs cèdent de la hauteur.
		if (type === 'counters') options.compact = servicesXl;

		const position = layout.mobile.indexOf(type);
		const order = position === -1 ? layout.mobile.length : position;
		const column = layout.plateau ? columns[0] : columns[(slot.col ?? 1) - 1];
		if (!column) continue;
		const resolved = {
			type,
			// Où la carte prend ses données : son type, et ses sources si elle en choisit.
			dataKey: dataKey(type, slot.sources),
			options,
			order,
			index,
			key: slotKey(slot),
			grow: slot.grow ?? 1,
			// Le minimum vaut aussi pour un YAML écrit à la main.
			height: slot.height
				? Math.max(slot.height, /** @type {Record<string, number>} */ (MIN_HEIGHTS)[type] ?? 1)
				: null,
			span: 1,
			beside: Boolean(slot.beside),
			...(layout.plateau ? { x: slot.x, y: slot.y, w: slot.w, h: slot.h } : {})
		};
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
 * Côté réel d'une case de hauteur. L'écran fait rarement un nombre exact de cases : on en prend le
 * nombre le plus proche et on répartit l'écart, pour que la grille tombe juste en haut comme en bas.
 * @param {number} available Hauteur disponible pour les cartes.
 * @param {number} cellTarget Côté visé d'une case.
 * @param {number} gap Écart entre deux cartes.
 */
export function gridCell(available, cellTarget, gap) {
	const rows = Math.max(1, Math.round((available + gap) / cellTarget));
	return (available + gap) / rows;
}

/**
 * Garde la hauteur disponible d'avant si elle n'a bougé que d'un arrondi. Sinon la grille recalcule ses
 * cases, la page change de hauteur d'un pixel, ce qui change l'arrondi : tout tremble sans fin.
 * @param {number | undefined} steady
 * @param {number} measured
 * @param {number} [slack] En pixels.
 */
export function steadyHeight(steady, measured, slack = 1.5) {
	return steady !== undefined && Math.abs(steady - measured) <= slack ? steady : measured;
}

/**
 * Pose un desk entier sous la barre d'édition : échelle et position, centré dans la place qui reste.
 * Jamais plus grand que nature.
 * @param {{ width: number, height: number }} sheet Taille du desk, sans échelle.
 * @param {{ width: number, height: number }} screen
 * @param {number} bar Hauteur de la barre.
 * @param {number} margin
 */
export function fitSheet(sheet, screen, bar, margin) {
	const room = { width: screen.width - margin * 2, height: screen.height - bar - margin * 2 };
	const scale = Math.min(1, room.width / sheet.width, room.height / sheet.height);
	return {
		scale,
		x: (screen.width - sheet.width * scale) / 2,
		y: bar + (screen.height - bar - sheet.height * scale) / 2
	};
}
