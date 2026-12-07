import { t } from '#lib/i18n/t.js';

/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'requests',
	get title() {
		return t('Demandes');
	},
	category: 'media',
	family: 'live',
	get description() {
		return t('les demandes de Seerr : en attente, puis les plus récentes');
	},
	size: { min: { w: 1, h: 2 }, default: { w: 2, h: 2 } },
	fill: true,
	options: {}
};
