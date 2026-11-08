/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'notes',
	title: 'Notes',
	size: { min: { w: 1, h: 1 }, default: { w: 1, h: 2 } },
	fill: true,
	options: { file: 'notes.md' }
};
