import * as v from 'valibot';
import { Http, INSECURE_FIELD, OPEN_FIELD, Secret, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'duplicati',
	address: 'http://192.0.2.38:8200',
	name: 'Duplicati',
	group: 'Infrastructure',
	help: 'Jeux de sauvegarde Duplicati : âge du dernier passage, taille distante et erreurs éventuelles.',
	fields: [
		{ key: 'url', label: 'Adresse', kind: 'url', required: true },
		{
			key: 'key',
			label: 'Mot de passe ou jeton',
			kind: 'secret',
			required: true,
			env: 'DUPLICATI_PASSWORD',
			help: 'Mot de passe de l’interface web Duplicati (2.1+) ou jeton d’accès.'
		},
		INSECURE_FIELD,
		OPEN_FIELD
	],
	schema: v.object({
		url: Http,
		key: Secret,
		insecure: v.optional(v.boolean(), false),
		href: v.optional(Http),
		severity: Severity
	}),
	docs: {
		'': 'Duplicati (port 8200) : jeux de sauvegarde, dernière date, volume de destination et état dans la carte Sauvegardes.',
		key: 'Mot de passe de l’interface Duplicati (ou jeton Bearer).'
	},
	severity: 'warning',
	machine: 'Duplicati',
	cards: ['backups']
};
