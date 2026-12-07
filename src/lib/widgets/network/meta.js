import { t } from '#lib/i18n/t.js';

/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'network',
	get title() {
		return t('Réseau');
	},
	category: 'network',
	family: 'probe',
	get description() {
		return t('tunnel, certificat, filtrage DNS, pare-feu');
	},
	size: { min: { w: 1, h: 2 }, default: { w: 1, h: 2 } },
	fill: false,
	options: {}
};
