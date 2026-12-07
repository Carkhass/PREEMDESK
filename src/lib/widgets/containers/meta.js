import { t } from '#lib/i18n/t.js';

/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'containers',
	get title() {
		return t('Conteneurs');
	},
	category: 'infra',
	family: 'probe',
	get description() {
		return t('chaque conteneur Docker, son état, son CPU et sa RAM, par Portainer ou Docker');
	},
	size: { min: { w: 1, h: 2 }, default: { w: 2, h: 3 } },
	fill: true,
	options: {}
};
