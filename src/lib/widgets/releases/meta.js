import { t } from '#lib/i18n/t.js';

/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'releases',
	get title() {
		return t('Calendrier');
	},
	category: 'media',
	family: 'view',
	get description() {
		return t('les sorties des 14 prochains jours, ou le mois');
	},
	size: { min: { w: 2, h: 2 }, default: { w: 3, h: 2 } },
	fill: true,
	options: {}
};
