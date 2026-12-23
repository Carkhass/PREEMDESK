import { t } from '#lib/i18n/t.js';

/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'facts',
	get title() {
		return t('Culture');
	},
	category: 'tools',
	family: 'home',
	get description() {
		return t('une anecdote de Wikipédia, et ce qui s’est passé à la même date');
	},
	size: { min: { w: 1, h: 1 }, default: { w: 1, h: 1 } },
	fill: false,
	options: {}
};
