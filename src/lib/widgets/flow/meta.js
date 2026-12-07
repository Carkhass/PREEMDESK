import { t } from '#lib/i18n/t.js';

/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'flow',
	get title() {
		return t('Flux');
	},
	category: 'network',
	family: 'view',
	get description() {
		return t('les chemins des données, débits mesurés');
	},
	size: { min: { w: 2, h: 2 }, default: { w: 3, h: 2 } },
	fill: true,
	options: {}
};
