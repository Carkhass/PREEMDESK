import { t } from '#lib/i18n/t.js';

/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'indexers',
	get title() {
		return t('Indexeurs');
	},
	category: 'media',
	family: 'probe',
	get description() {
		return t(
			'chaque indexeur de Prowlarr, en échec ou non, ses requêtes et ses envois sur 7 jours'
		);
	},
	size: { min: { w: 1, h: 2 }, default: { w: 2, h: 3 } },
	fill: true,
	options: {}
};
