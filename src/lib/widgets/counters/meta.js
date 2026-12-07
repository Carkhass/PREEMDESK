import { t } from '#lib/i18n/t.js';

/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'counters',
	get title() {
		return t('Compteurs');
	},
	category: 'media',
	family: 'none',
	get description() {
		return t('films, séries, albums, livres, demandes');
	},
	size: { min: { w: 2, h: 1 }, default: { w: 3, h: 1 } },
	fill: false,
	options: {}
};
