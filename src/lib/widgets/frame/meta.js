/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'frame',
	title: 'Page',
	category: 'tools',
	family: 'view',
	description:
		'une page web dans la carte : un panneau Grafana, une page de statut, ce qui n’a pas d’API',
	size: { min: { w: 1, h: 2 }, default: { w: 2, h: 2 } },
	fill: true,
	options: {}
};
