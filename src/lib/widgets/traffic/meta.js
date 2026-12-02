/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'traffic',
	title: 'Ressources',
	category: 'infra',
	family: 'view',
	description: 'courbes CPU, RAM et I/O, de 1 h à 1 an',
	size: { min: { w: 2, h: 2 }, default: { w: 3, h: 2 } },
	fill: true,
	options: {}
};
