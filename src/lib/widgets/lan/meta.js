import { t } from '#lib/i18n/t.js';
import { CARD_SIZES } from '../plateau.js';

const { min, def } = CARD_SIZES.lan;

/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'lan',
	get title() {
		return t('Réseau local');
	},
	category: 'network',
	get description() {
		return t(
			'les appareils du réseau : le câble en circuit, de la box aux switchs, et le Wi-Fi en constellations'
		);
	},
	family: 'view',
	size: { min: { w: min[0], h: min[1] }, default: { w: def[0], h: def[1] } },
	fill: true,
	options: {}
};
