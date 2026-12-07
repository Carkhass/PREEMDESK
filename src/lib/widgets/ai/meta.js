import { t } from '#lib/i18n/t.js';

/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'ai',
	get title() {
		return t('IA');
	},
	category: 'tools',
	family: 'probe',
	get description() {
		return t(
			'jetons consommés par l’assistant aujourd’hui (face au plafond), cette semaine, ce mois et cette année, et son modèle'
		);
	},
	size: { min: { w: 1, h: 1 }, default: { w: 1, h: 2 } },
	fill: true,
	options: {}
};
