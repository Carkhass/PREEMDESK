import * as v from 'valibot';
import { Http, INSECURE_FIELD, OPEN_FIELD, Secret, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'wgeasy',
	address: 'http://192.0.2.55:51821',
	name: 'WireGuard (wg-easy)',
	group: 'Réseau',
	help: 'Clients WireGuard, leur adresse IP et leur dernier handshake, dans la carte Accès distant. wg-easy 13 ou 14 : la v15, dont l’API a changé, n’est pas lue.',
	fields: [
		{ key: 'url', label: 'Adresse wg-easy', kind: 'url', required: true },
		{
			key: 'key',
			label: 'Mot de passe',
			kind: 'secret',
			required: true,
			env: 'WGEASY_PASSWORD',
			help: 'Mot de passe de l’interface web wg-easy (connexion session automatique).'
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
		'': 'wg-easy 13 ou 14 (port 51821) : pairs WireGuard, statut en ligne (handshake récent) et adresses IP dans la carte Accès distant.',
		key: 'Mot de passe d’administration wg-easy.'
	},
	severity: 'warning',
	machine: 'WireGuard',
	cards: ['remote']
};
