import { t } from '#lib/i18n/t.js';

/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'energy',
	get title() {
		return t('Énergie');
	},
	category: 'infra',
	family: 'home',
	get description() {
		return t('watts en direct, consommation kWh et coût électrique');
	},
	size: { min: { w: 12, h: 6 }, default: { w: 18, h: 12 } },
	fill: true,
	options: {}
};
