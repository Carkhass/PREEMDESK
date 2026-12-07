import { t } from '#lib/i18n/t.js';

/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'services',
	get title() {
		return t('Services');
	},
	category: 'infra',
	family: 'view',
	get description() {
		return t('l’état de chaque service, par gestionnaire');
	},
	size: { min: { w: 2, h: 2 }, default: { w: 3, h: 2 } },
	fill: false,
	options: { xl: false }
};
