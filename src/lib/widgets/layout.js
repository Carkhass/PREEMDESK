import { CENTER_TYPES, MIN_HEIGHTS } from './types.js';

/**
 * @typedef {{ type: string, col: number, row?: 'bottom', span?: number, grow?: number, height?: number, beside?: boolean, center?: boolean, options?: Record<string, unknown> }} SlotConfig
 * @typedef {{ columns: string[], widgets: SlotConfig[], mobile: string[] }} LayoutConfig
 * @typedef {{ type: string, options: Record<string, unknown>, order: number, center: boolean, index: number, key: string, grow: number, height: number | null, span: number, beside: boolean }} Slot
 * @typedef {{ main: Slot[], bottom: Slot[], band: Slot | null, covered: boolean }} Column
 */

/**
 * Identité d'un widget dans une disposition, stable quand il change de place.
 * @param {{ type: string, center?: boolean }} widget
 */
export function slotKey(widget) {
	return `${widget.type}|${widget.center === false ? 'seule' : 'bloc'}`;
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
 * Disposition desktop de la config, avec l'ordre d'empilement mobile.
 * @param {any} config
 * @param {boolean} [wide] Grand écran : sa disposition, si la config en a une.
 * @returns {LayoutConfig}
 */
export function toLayout(config, wide = false) {
	const chosen = (wide && config.layouts.wide) || config.layouts.desktop;
	return { ...chosen, mobile: config.layouts.mobile?.widgets ?? [] };
}

/**
 * Colonnes CSS : une colonne `1fr` peut rétrécir sous la largeur de son contenu.
 * @param {string[]} columns
 */
export function gridColumns(columns) {
	return columns.map((column) => (column === '1fr' ? 'minmax(0, 1fr)' : column)).join(' ');
}

/**
 * Applique les choix de blocs à une disposition : bloc central, widgets masqués,
 * calendrier à la place du terminal, ordre d'empilement sur mobile.
 * @param {LayoutConfig} layout
 * @param {import('#lib/theme/appearance.js').Appearance} appearance
 * @returns {Column[]}
 */
export function resolveLayout(layout, appearance) {
	const {
		center,
		centerBlock,
		servicesXl,
		serviceSort,
		metricStyle,
		trafficRange,
		terminalHide,
		counters,
		terminal,
		cameras
	} = appearance;

	/** @type {Column[]} */
	const columns = layout.columns.map(() => ({ main: [], bottom: [], band: null, covered: false }));

	for (const [index, slot] of layout.widgets.entries()) {
		let { type } = slot;
		const options = { ...slot.options };
		let isCenter = false;

		if (type === 'counters' && !counters) continue;
		if (type === 'cameras' && !cameras) continue;
		if (CENTER_TYPES.includes(type) && slot.center !== false) {
			if (!centerBlock) continue;
			type = center;
			isCenter = true;
		}
		if (type === 'services') {
			options.xl = servicesXl;
			options.sort = serviceSort;
			options.expand = !centerBlock;
		}
		if (type === 'node') options.chart = metricStyle === 'chart';
		if (type === 'traffic') options.range = trafficRange;
		if (type === 'terminal') options.hide = terminalHide;
		// Services agrandis et bloc central ensemble : les compteurs cèdent de la hauteur.
		if (type === 'counters') options.compact = servicesXl && centerBlock;
		if (type === 'terminal' && !terminal) type = 'calendar';

		const position = layout.mobile.indexOf(type);
		const order = position === -1 ? layout.mobile.length : position;
		const column = columns[slot.col - 1];
		if (!column) continue;
		const resolved = {
			type,
			options,
			order,
			center: isCenter,
			index,
			key: slotKey(slot),
			grow: slot.grow ?? 1,
			// Le minimum vaut aussi pour un YAML écrit à la main.
			height: slot.height
				? Math.max(slot.height, /** @type {Record<string, number>} */ (MIN_HEIGHTS)[type] ?? 1)
				: null,
			span: 1,
			beside: Boolean(slot.beside)
		};
		const start = slot.col - 1;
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
