import { t } from '#lib/i18n/t.js';

/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'ups',
	get title() {
		return t('Onduleur');
	},
	category: 'infra',
	family: 'probe',
	get description() {
		return t('batterie, autonomie et consommation de l’onduleur');
	},
	size: { min: { w: 1, h: 1 }, default: { w: 1, h: 2 } },
	fill: true,
	options: {}
};
