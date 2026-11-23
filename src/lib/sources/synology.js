import * as v from 'valibot';
import { Http, INSECURE_FIELD, LOGIN_HELP, OPEN_FIELD, Secret, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'synology',
	address: 'https://192.0.2.10:5001',
	name: 'Synology DSM',
	group: 'Infrastructure',
	help: 'NAS Synology (DSM 7) : volumes, disques et leurs températures, conteneurs et VM, avec un historique tenu par Preemdesk. DSM n’a pas de clé d’API : un compte dédié, sans double authentification. DSM réserve l’état des volumes aux administrateurs.',
	fields: [
		{ key: 'url', label: 'Adresse', kind: 'url', required: true },
		{
			key: 'login',
			label: 'Identifiants',
			kind: 'secret',
			required: true,
			env: 'SYNOLOGY_LOGIN',
			help: `Un compte dédié, sans double authentification. ${LOGIN_HELP}`
		},
		INSECURE_FIELD,
		OPEN_FIELD
	],
	schema: v.object({
		url: Http,
		login: Secret,
		insecure: v.optional(v.boolean(), false),
		href: v.optional(Http),
		severity: Severity
	}),
	docs: {
		'': 'NAS Synology (DSM 7), par son API web : volumes, disques, conteneurs et VM. login : un compte dédié sans double authentification, utilisateur!motdepasse.',
		url: 'Adresse de DSM, port 5001 en https (5000 en http).',
		login: 'Le compte de Preemdesk, utilisateur!motdepasse, par ${SYNOLOGY_LOGIN}.',
		insecure: 'Accepter le certificat auto-signé de DSM.'
	},
	severity: 'critical',
	// Le test ouvre une session : il est dans synology.server.js.
	machine: 'Synology',
	cards: ['node', 'guests', 'storage', 'traffic']
};
