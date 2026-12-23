import { t } from '#lib/i18n/t.js';

/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'gallery',
	get title() {
		return t('Galerie');
	},
	category: 'tools',
	family: 'home',
	get description() {
		return t('des images plein cadre : Wallhaven, NASA, un dossier ou Immich');
	},
	size: { min: { w: 1, h: 1 }, default: { w: 1, h: 1 } },
	fill: false,
	options: {}
};
