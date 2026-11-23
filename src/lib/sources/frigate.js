import * as v from 'valibot';
import { Http, INSECURE_FIELD, LOGIN_HELP, OPEN_FIELD, Secret, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'frigate',
	address: 'http://192.0.2.10:5000',
	name: 'Frigate',
	group: 'Maison',
	help: 'Caméras et détections.',
	fields: [
		{ key: 'url', label: 'Adresse', kind: 'url', required: true },
		{
			key: 'login',
			label: 'Identifiants',
			kind: 'secret',
			env: 'FRIGATE_LOGIN',
			help: `Pour le port authentifié de Frigate (8971). ${LOGIN_HELP} Vide pour son port interne (5000), sans connexion : de préférence un utilisateur au rôle viewer.`
		},
		{ ...INSECURE_FIELD, help: 'Le port 8971 de Frigate sert souvent un certificat auto-signé.' },
		OPEN_FIELD,
		{
			key: 'ptz',
			label: 'Piloter les caméras (PTZ)',
			kind: 'bool',
			help: 'Une croix et les positions enregistrées dans la caméra agrandie, depuis le réseau local seulement. Sur le port 8971, il faut un compte Frigate qui a le droit de piloter.'
		}
	],
	schema: v.object({
		url: Http,
		login: v.optional(Secret),
		insecure: v.optional(v.boolean()),
		href: v.optional(Http),
		ptz: v.optional(v.boolean()),
		severity: Severity
	}),
	docs: {
		'': 'Caméras et détections. Les images et le direct passent par Preemdesk, jamais en direct.',
		login:
			'Identifiants du port authentifié de Frigate (8971), au format utilisateur!motdepasse, par ${FRIGATE_LOGIN}. Absent : le port interne (5000), sans connexion.',
		insecure: 'Accepter le certificat auto-signé du port 8971 de Frigate.',
		ptz: 'true : la caméra agrandie montre une croix de direction et ses positions enregistrées, pour les caméras qui ont le PTZ (ONVIF dans Frigate). Du réseau local seulement, coupé par PREEMDESK_READONLY. Sur le port 8971, le compte doit avoir le droit de piloter. Absent : pas de commande.'
	},
	severity: 'warning',
	// Le test se connecte s'il le faut : il est dans frigate.server.js.
	cards: ['cameras'],
	metrics: ['frigate.cameras']
};
