import { t } from '#lib/i18n/t.js';

export const meta = {
	type: 'git',
	get title() {
		return t('Git');
	},
	category: 'tools',
	get description() {
		return t('Actions, Pull Requests, commits, activité et trafic des dépôts GitHub.');
	},
	family: /** @type {const} */ ('probe'),
	size: { min: { w: 1, h: 7 }, default: { w: 1, h: 12 } },
	fill: true,
	options: {}
};
