import { t } from '#lib/i18n/t.js';

/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'tabs',
	get title() {
		return t('Carte à onglets');
	},
	category: 'tools',
	family: 'none',
	get description() {
		return t('regroupe plusieurs cartes dans un seul emplacement');
	},
	size: { min: { w: 2, h: 2 }, default: { w: 3, h: 2 } },
	fill: true,
	options: {}
};
