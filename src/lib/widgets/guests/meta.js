import { t } from '#lib/i18n/t.js';

/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'guests',
	get title() {
		return t('Invités');
	},
	category: 'infra',
	family: 'probe',
	get description() {
		return t('VM et conteneurs, leur état et leur charge');
	},
	size: { min: { w: 1, h: 2 }, default: { w: 1, h: 3 } },
	fill: true,
	options: {}
};
