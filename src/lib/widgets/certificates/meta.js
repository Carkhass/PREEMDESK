/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'certificates',
	title: 'Certificats',
	category: 'network',
	family: 'probe',
	description: 'les certificats des hôtes en https, leur émetteur et les jours qui leur restent',
	size: { min: { w: 1, h: 2 }, default: { w: 2, h: 3 } },
	fill: true,
	options: {}
};
