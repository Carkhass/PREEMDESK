/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'node',
	title: 'Hyperviseur',
	category: 'infra',
	family: 'probe',
	description: 'CPU, RAM, températures et réseau d’une machine',
	size: { min: { w: 1, h: 3 }, default: { w: 1, h: 3 } },
	fill: false,
	options: {}
};
