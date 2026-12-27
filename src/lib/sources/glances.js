import * as v from 'valibot';
import { Http, INSECURE_FIELD, LOGIN_HELP, OPEN_FIELD, Secret, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'glances',
	address: 'http://192.0.2.10:61208',
	name: 'Glances',
	group: 'Infrastructure',
	help: 'N’importe quelle machine, Linux, Windows ou macOS : CPU, RAM, disques, réseau, températures, et ses processus (TOP). Une carte Hyperviseur, Stockage et une ligne de Ressources, avec un historique tenu par Preemdesk.',
	fields: [
		{
			key: 'url',
			label: 'Adresse',
			kind: 'url',
			required: true
		},
		{
			key: 'login',
			label: 'Identifiants',
			kind: 'secret',
			env: 'GLANCES_LOGIN',
			help: `Seulement si Glances a un mot de passe (glances -w --password). ${LOGIN_HELP}`
		},
		INSECURE_FIELD,
		OPEN_FIELD
	],
	schema: v.object({
		url: Http,
		login: v.optional(Secret),
		insecure: v.optional(v.boolean()),
		href: v.optional(Http),
		severity: Severity
	}),
	docs: {
		'': 'Une machine par Glances (glances -w, port 61208, API v4 ou v3) : cartes Hyperviseur, Stockage, Ressources, et le TOP de ses processus.',
		url: 'Adresse de Glances, sans /api : http://machine:61208.',
		login: 'Identifiants de Glances, s’il en a un (utilisateur!motdepasse), par ${GLANCES_LOGIN}.',
		insecure: 'Accepter un certificat auto-signé.'
	},
	// Le test se connecte, v4 puis v3 : il est dans glances.server.js.
	severity: 'warning',
	machine: 'machine (Glances)',
	cards: ['node', 'storage', 'traffic']
};
