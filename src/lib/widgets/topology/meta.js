import { t } from '#lib/i18n/t.js';

/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'topology',
	get title() {
		return t('Topologie');
	},
	category: 'infra',
	family: 'view',
	get description() {
		return t('vue circuit des machines et impact d’une panne');
	},
	size: { min: { w: 2, h: 4 }, default: { w: 3, h: 6 } },
	fill: true,
	options: {}
};
