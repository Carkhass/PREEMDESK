import * as v from 'valibot';
import { Http, INSECURE_FIELD, OPEN_FIELD, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'proxmox',
	address: 'https://192.0.2.10:8006',
	name: 'Proxmox',
	group: 'Infrastructure',
	help: 'Nœud, invités, stockage et charge. Un jeton en lecture seule suffit (rôle PVEAuditor).',
	fields: [
		{ key: 'url', label: 'Adresse', kind: 'url', required: true },
		{ key: 'node', label: 'Nom du nœud', kind: 'text', required: true },
		{
			key: 'token',
			label: 'Jeton',
			kind: 'secret',
			required: true,
			env: 'PVE_TOKEN',
			help: 'Au format utilisateur@pam!nom=valeur.'
		},
		INSECURE_FIELD,
		OPEN_FIELD,
		{ key: 'storages', label: 'Volumes à afficher', kind: 'list', help: 'Tous si vide.' }
	],
	schema: v.object({
		url: Http,
		node: v.pipe(v.string(), v.nonEmpty()),
		token: v.pipe(v.string(), v.nonEmpty()),
		insecure: v.optional(v.boolean(), false),
		href: v.optional(Http),
		// Volumes à afficher, tous par défaut.
		storages: v.optional(v.array(v.string())),
		severity: Severity
	}),
	docs: {
		'': 'Nœud, invités, stockage et charge. Un jeton en lecture seule suffit (rôle PVEAuditor).',
		node: 'Nom du nœud Proxmox à afficher.',
		token: 'Jeton au format utilisateur@pam!nom=valeur, en référence ${PVE_TOKEN} vers .env.',
		storages: 'Volumes à afficher dans la carte Stockage. Absent : tous.'
	},
	severity: 'critical',
	probe: (values) => ({
		url: `${values.url}/api2/json/version`,
		headers: { Authorization: `PVEAPIToken=${values.token}` },
		insecure: values.insecure === true
	}),
	machine: 'nœud Proxmox',
	cards: ['node', 'guests', 'storage', 'traffic', 'backups'],
	metrics: ['proxmox.guests']
};
