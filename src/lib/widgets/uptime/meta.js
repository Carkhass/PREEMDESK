/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'uptime',
	title: 'Disponibilité',
	category: 'infra',
	description: "chaque sonde d'Uptime Kuma, en ligne ou en panne, et son temps de réponse",
	size: { min: { w: 1, h: 2 }, default: { w: 2, h: 3 } },
	fill: true,
	options: {}
};
