import { CENTER_TYPES } from './types.js';

/**
 * @typedef {{ type: string, col: number, row?: 'bottom', options?: Record<string, unknown> }} SlotConfig
 * @typedef {{ columns: string[], widgets: SlotConfig[], mobile: string[] }} LayoutConfig
 * @typedef {{ type: string, options: Record<string, unknown>, order: number, center: boolean }} Slot
 * @typedef {{ main: Slot[], bottom: Slot[] }} Column
 */

/**
 * Disposition desktop de la config, avec l'ordre d'empilement mobile.
 * @param {any} config
 * @returns {LayoutConfig}
 */
export function toLayout(config) {
	return { ...config.layouts.desktop, mobile: config.layouts.mobile?.widgets ?? [] };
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
	const columns = layout.columns.map(() => ({ main: [], bottom: [] }));

	for (const slot of layout.widgets) {
		let { type } = slot;
		const options = { ...slot.options };
		let isCenter = false;

		if (type === 'counters' && !counters) continue;
		if (type === 'cameras' && !cameras) continue;
		if (CENTER_TYPES.includes(type)) {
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
		(slot.row === 'bottom' ? column.bottom : column.main).push({
			type,
			options,
			order,
			center: isCenter
		});
	}
	return columns;
}
