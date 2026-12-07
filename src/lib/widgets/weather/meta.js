import { t } from '#lib/i18n/t.js';

/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'weather',
	get title() {
		return t('Météo');
	},
	category: 'tools',
	family: 'home',
	get description() {
		return t('le temps qu’il fait et les prévisions');
	},
	size: { min: { w: 1, h: 1 }, default: { w: 1, h: 1 } },
	fill: false,
	options: {}
};
