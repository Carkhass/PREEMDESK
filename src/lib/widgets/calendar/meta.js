import { t } from '#lib/i18n/t.js';

/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'calendar',
	get title() {
		return t('À venir');
	},
	category: 'media',
	family: 'view',
	get description() {
		return t('les épisodes et films à venir, jour par jour');
	},
	size: { min: { w: 1, h: 2 }, default: { w: 1, h: 3 } },
	fill: true,
	options: {}
};
