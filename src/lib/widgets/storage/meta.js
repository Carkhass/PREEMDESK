import { t } from '#lib/i18n/t.js';

/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'storage',
	get title() {
		return t('Stockage');
	},
	category: 'infra',
	family: 'probe',
	get description() {
		return t('disques, volumes et parité');
	},
	size: { min: { w: 1, h: 1 }, default: { w: 1, h: 2 } },
	fill: false,
	options: {}
};
