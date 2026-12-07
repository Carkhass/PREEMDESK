import { t } from '#lib/i18n/t.js';

/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'home',
	get title() {
		return t('Maison');
	},
	category: 'home',
	family: 'probe',
	get description() {
		return t('Home Assistant : la maison résumée, et les entités choisies');
	},
	size: { min: { w: 1, h: 1 }, default: { w: 1, h: 1 } },
	fill: false,
	options: {}
};
