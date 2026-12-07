import { t } from '#lib/i18n/t.js';

/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'terminal',
	get title() {
		return t('Terminal');
	},
	category: 'tools',
	family: 'view',
	get description() {
		return t('le journal du homelab ; déverrouillé, un shell');
	},
	size: { min: { w: 1, h: 2 }, default: { w: 1, h: 3 } },
	fill: true,
	options: {}
};
