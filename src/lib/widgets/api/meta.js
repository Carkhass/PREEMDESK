import { t } from '#lib/i18n/t.js';

/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'api',
	get title() {
		return t('API');
	},
	category: 'tools',
	// Une sonde quand une condition peut la mettre en défaut (`options.alert`) ; sinon un onglet, à son titre.
	family: 'probe',
	get description() {
		return t(
			'les champs choisis d’une API JSON, en chiffres ou en liste : pour les services sans intégration dédiée'
		);
	},
	size: { min: { w: 1, h: 2 }, default: { w: 2, h: 2 } },
	fill: true,
	options: {}
};
