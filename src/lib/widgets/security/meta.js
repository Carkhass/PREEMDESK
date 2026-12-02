/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'security',
	title: 'Sécurité',
	category: 'network',
	family: 'view',
	description:
		'les adresses bannies par CrowdSec, le scénario qui les a prises et le temps qui leur reste',
	size: { min: { w: 1, h: 2 }, default: { w: 2, h: 3 } },
	fill: true,
	options: {}
};
