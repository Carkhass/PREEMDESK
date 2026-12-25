import { t } from '#lib/i18n/t.js';

/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'printer3d',
	get title() {
		return t('Impression 3D');
	},
	category: 'home',
	family: /** @type {const} */ ('probe'),
	get description() {
		return t('progression, couches, buse/plateau et bobines (Bambu Lab, Klipper, OctoPrint)');
	},
	size: { min: { w: 2, h: 6 }, default: { w: 2, h: 7 } },
	fill: false,
	options: {}
};
