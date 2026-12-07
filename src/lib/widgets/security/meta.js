import { t } from '#lib/i18n/t.js';

/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'security',
	get title() {
		return t('Sécurité');
	},
	category: 'network',
	family: 'view',
	get description() {
		return t('adresses bannies par CrowdSec, scénario déclencheur et durée restante');
	},
	size: { min: { w: 1, h: 2 }, default: { w: 2, h: 3 } },
	fill: true,
	options: {}
};
