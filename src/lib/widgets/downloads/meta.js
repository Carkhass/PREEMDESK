/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'downloads',
	title: 'Téléchargements',
	category: 'media',
	family: 'probe',
	description: 'téléchargements en cours, bloqués, terminés',
	size: { min: { w: 1, h: 2 }, default: { w: 2, h: 3 } },
	fill: true,
	options: {}
};
