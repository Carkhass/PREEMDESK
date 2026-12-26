import { t } from '#lib/i18n/t.js';

export const meta = {
	type: 'automations',
	get title() {
		return t('Automatisations & CI');
	},
	category: 'tools',
	get description() {
		return t('Pipelines GitLab CI / Woodpecker, statut des runners et workflows n8n.');
	},
	family: /** @type {const} */ ('probe'),
	size: { min: { w: 1, h: 6 }, default: { w: 1, h: 8 } },
	fill: false,
	options: {}
};
