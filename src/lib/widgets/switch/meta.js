import { t } from '#lib/i18n/t.js';
import { CARD_SIZES } from '../plateau.js';

const { min, def } = CARD_SIZES.switch;

/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'switch',
	get title() {
		return t('SWITCH');
	},
	category: 'network',
	get description() {
		return t('Façade RJ45/SFP+, vitesse, débits, erreurs et PoE d’un switch SNMP.');
	},
	family: 'probe',
	size: { min: { w: min[0], h: min[1] }, default: { w: def[0], h: def[1] } },
	fill: false,
	options: {
		compact: false
	}
};
