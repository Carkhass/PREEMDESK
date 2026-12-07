import { t } from '#lib/i18n/t.js';

/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'router',
	get title() {
		return t('Box');
	},
	category: 'network',
	family: 'probe',
	get description() {
		return t('la box : état de la ligne, débit en direct, appareils connectés, Wi-Fi');
	},
	size: { min: { w: 1, h: 1 }, default: { w: 1, h: 1 } },
	fill: false,
	options: {}
};
