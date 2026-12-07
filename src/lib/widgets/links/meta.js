import { t } from '#lib/i18n/t.js';

/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'links',
	get title() {
		return t('Liens');
	},
	category: 'tools',
	family: 'home',
	get description() {
		return t('favoris par groupe');
	},
	size: { min: { w: 1, h: 1 }, default: { w: 1, h: 1 } },
	fill: false,
	options: { groups: [] }
};
