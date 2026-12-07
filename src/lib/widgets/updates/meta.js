import { t } from '#lib/i18n/t.js';

/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'updates',
	get title() {
		return t('Mises à jour');
	},
	category: 'infra',
	family: 'probe',
	get description() {
		return t('images Docker ayant une mise à jour disponible (What’s Up Docker ou Cup)');
	},
	size: { min: { w: 1, h: 2 }, default: { w: 2, h: 2 } },
	fill: true,
	options: {}
};
