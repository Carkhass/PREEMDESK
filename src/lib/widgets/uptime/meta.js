import { t } from '#lib/i18n/t.js';

/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'uptime',
	get title() {
		return t('Disponibilité');
	},
	category: 'infra',
	family: 'probe',
	get description() {
		return t(
			'chaque sonde d’Uptime Kuma ou de Gatus, en ligne ou en panne, et son temps de réponse'
		);
	},
	size: { min: { w: 1, h: 2 }, default: { w: 2, h: 3 } },
	fill: true,
	options: {}
};
