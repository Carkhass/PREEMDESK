import { t } from '#lib/i18n/t.js';

/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'plex-now',
	get title() {
		return t('Lecture');
	},
	category: 'media',
	family: 'live',
	get description() {
		return t('lecture en cours, ajouts récents et sorties à venir');
	},
	size: { min: { w: 1, h: 1 }, default: { w: 2, h: 1 } },
	fill: false,
	options: {}
};
