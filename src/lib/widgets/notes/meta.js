import { t } from '#lib/i18n/t.js';

/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'notes',
	get title() {
		return t('Notes');
	},
	category: 'tools',
	family: 'home',
	get description() {
		return t('un fichier Markdown, tâches à cocher');
	},
	size: { min: { w: 1, h: 1 }, default: { w: 1, h: 2 } },
	fill: true,
	options: { file: 'notes.md' }
};
