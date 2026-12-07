import { t } from '#lib/i18n/t.js';

/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'alerts',
	get title() {
		return t('Alertes');
	},
	category: 'tools',
	family: 'view',
	get description() {
		return t('ce qui ne va pas, du plus grave au moins grave');
	},
	size: { min: { w: 1, h: 1 }, default: { w: 1, h: 1 } },
	fill: false,
	options: {}
};
