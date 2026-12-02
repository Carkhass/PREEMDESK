/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'containers',
	title: 'Conteneurs',
	category: 'infra',
	family: 'probe',
	description: 'chaque conteneur Docker, son état, son CPU et sa RAM, par Portainer ou Docker',
	size: { min: { w: 1, h: 2 }, default: { w: 2, h: 3 } },
	fill: true,
	options: {}
};
