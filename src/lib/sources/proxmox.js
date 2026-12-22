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
			help: 'L’ID du jeton, un =, puis son secret, les deux montrés par Proxmox à sa création (preemdesk@pve!dash=8f3c…). Le royaume est pve pour un utilisateur créé dans Proxmox, pam pour un compte Linux.'
		},
		INSECURE_FIELD,
		OPEN_FIELD,
		{
			key: 'sensors',
			label: 'Adresse des sondes',
			kind: 'url',
			help: 'Node Exporter sur ce Proxmox, en /metrics : la charge de chaque cœur et les températures (http://192.0.2.10:9100/metrics).'
		},
		{ key: 'storages', label: 'Volumes à afficher', kind: 'list', help: 'Tous si vide.' }
	],
	schema: v.object({
		url: Http,
		node: v.pipe(v.string(), v.nonEmpty()),
		token: v.pipe(v.string(), v.nonEmpty()),
		insecure: v.optional(v.boolean(), false),
		href: v.optional(Http),
		sensors: v.optional(Http),
		// Volumes à afficher, tous par défaut.
		storages: v.optional(v.array(v.string())),
		severity: Severity
	}),
	docs: {
		'': 'Nœud, invités, stockage et charge. Un jeton en lecture seule suffit (rôle PVEAuditor).',
		node: 'Nom du nœud Proxmox à afficher.',
		token:
			'Jeton : son ID (utilisateur@royaume!nom), un =, puis son secret, en référence ${PVE_TOKEN} vers .env. Royaume pve pour un utilisateur créé dans Proxmox, pam pour un compte Linux.',
		sensors:
			'Node Exporter installé sur ce Proxmox, en /metrics : la charge de chaque cœur et les températures (voir docs/sondes.md). Absent : la source sensors, pour le premier Proxmox seulement.',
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
