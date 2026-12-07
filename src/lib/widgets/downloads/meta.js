import { t } from '#lib/i18n/t.js';

/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'downloads',
	get title() {
		return t('Téléchargements');
	},
	category: 'media',
	family: 'probe',
	get description() {
		return t('téléchargements en cours, bloqués, terminés');
	},
	size: { min: { w: 1, h: 2 }, default: { w: 2, h: 3 } },
	fill: true,
	options: {}
};
