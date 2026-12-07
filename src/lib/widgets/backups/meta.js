import { t } from '#lib/i18n/t.js';

/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'backups',
	get title() {
		return t('Sauvegardes');
	},
	category: 'infra',
	family: 'probe',
	get description() {
		return t(
			'la dernière sauvegarde de chaque machine, son âge et sa taille, par Proxmox ou Proxmox Backup Server'
		);
	},
	size: { min: { w: 1, h: 2 }, default: { w: 2, h: 3 } },
	fill: true,
	options: {}
};
