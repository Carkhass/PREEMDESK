/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'updates',
	title: 'Mises à jour',
	category: 'infra',
	family: 'probe',
	description: "les images Docker en retard, d'après What's Up Docker ou Cup",
	size: { min: { w: 1, h: 2 }, default: { w: 2, h: 2 } },
	fill: true,
	options: {}
};
