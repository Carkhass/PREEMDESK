import { t } from '#lib/i18n/t.js';

/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'ticker',
	get title() {
		return t('Bandeau');
	},
	category: 'tools',
	family: 'none',
	get description() {
		return t('le bandeau d’actualité');
	},
	size: { min: { w: 3, h: 1 }, default: { w: 3, h: 1 } },
	fill: false,
	options: {}
};
