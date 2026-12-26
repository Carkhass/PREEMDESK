import { t } from '#lib/i18n/t.js';

export const meta = {
	type: 'sync',
	get title() {
		return t('Fichiers & Sync');
	},
	category: 'infra',
	get description() {
		return t('Syncthing (dossiers, pairs, conflits) et stockage objet S3 (MinIO / Garage).');
	},
	family: /** @type {const} */ ('probe'),
	size: { min: { w: 1, h: 6 }, default: { w: 1, h: 8 } },
	fill: false,
	options: {}
};
