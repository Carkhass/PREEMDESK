/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'backups',
	title: 'Sauvegardes',
	category: 'infra',
	family: 'probe',
	description:
		'la dernière sauvegarde de chaque machine, son âge et sa taille, par Proxmox ou Proxmox Backup Server',
	size: { min: { w: 1, h: 2 }, default: { w: 2, h: 3 } },
	fill: true,
	options: {}
};
