/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'api',
	title: 'API',
	category: 'tools',
	// Une sonde quand une condition peut la mettre en défaut (`options.alert`) ; sinon un onglet, à son titre.
	family: 'probe',
	description:
		"les champs choisis d'une API JSON quelconque, en chiffres ou en liste : la carte des services sans carte",
	size: { min: { w: 1, h: 2 }, default: { w: 2, h: 2 } },
	fill: true,
	options: {}
};
