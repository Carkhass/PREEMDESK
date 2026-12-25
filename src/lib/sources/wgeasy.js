import * as v from 'valibot';
import { Http, INSECURE_FIELD, OPEN_FIELD, Secret, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'wgeasy',
	address: 'http://192.0.2.55:51821',
	name: 'WireGuard (wg-easy)',
	group: 'Réseau',
	help: 'Clients WireGuard, dernier handshake et trafic Rx/Tx via wg-easy (v13/v14/v15) dans la carte VPN.',
	fields: [
		{ key: 'url', label: 'Adresse wg-easy', kind: 'url', required: true },
		{
			key: 'key',
			label: 'Mot de passe ou jeton',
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
		'': 'wg-easy (port 51821) : pairs WireGuard, statut en ligne (handshake récent) et adresses IP dans la carte VPN.',
		key: 'Mot de passe d’administration wg-easy.'
	},
	severity: 'warning',
	machine: 'WireGuard',
	cards: ['remote']
};
