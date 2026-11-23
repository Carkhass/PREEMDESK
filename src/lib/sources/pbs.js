import * as v from 'valibot';
import { Http, INSECURE_FIELD, OPEN_FIELD, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'pbs',
	address: 'https://192.0.2.10:8007',
	name: 'Proxmox Backup Server',
	group: 'Infrastructure',
	help: 'Les sauvegardes de chaque machine, leur vérification et la place des datastores. Un jeton en lecture seule suffit (rôle Audit).',
	fields: [
		{ key: 'url', label: 'Adresse', kind: 'url', required: true },
		{
			key: 'token',
			label: 'Jeton',
			kind: 'secret',
			required: true,
			env: 'PBS_TOKEN',
			help: 'Au format utilisateur@pbs!nom:valeur.'
		},
		INSECURE_FIELD,
		OPEN_FIELD
	],
	schema: v.object({
		url: Http,
		token: v.pipe(v.string(), v.nonEmpty()),
		insecure: v.optional(v.boolean(), false),
		href: v.optional(Http),
		severity: Severity
	}),
	docs: {
		'': 'Proxmox Backup Server (port 8007) : la dernière sauvegarde de chaque machine, sa vérification, la place des datastores, dans la carte Sauvegardes. Un jeton en lecture seule suffit (rôle Audit sur /).',
		token: 'Jeton au format utilisateur@pbs!nom:valeur, en référence ${PBS_TOKEN} vers .env.'
	},
	severity: 'warning',
	probe: (values) => ({
		url: `${values.url}/api2/json/version`,
		headers: { Authorization: `PBSAPIToken=${values.token}` },
		insecure: values.insecure === true
	}),
	machine: 'Proxmox Backup Server',
	cards: ['backups']
};
