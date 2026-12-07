import { t } from '#lib/i18n/t.js';

/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'node',
	get title() {
		return t('Hyperviseur');
	},
	category: 'infra',
	family: 'probe',
	get description() {
		return t('CPU, RAM, températures et réseau d’une machine');
	},
	size: { min: { w: 1, h: 3 }, default: { w: 1, h: 3 } },
	fill: false,
	options: {}
};
