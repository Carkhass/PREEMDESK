import * as v from 'valibot';
import { splitLogin } from '#lib/providers/json.js';
import { Http, INSECURE_FIELD, LOGIN_HELP, Secret, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'npm',
	address: 'http://192.0.2.10:81',
	name: 'Nginx Proxy Manager',
	group: 'Réseau',
	help: 'Ses hôtes en https, dans la carte Certificats. Un utilisateur aux droits « voir » sur les proxy hosts suffit.',
	fields: [
		{ key: 'url', label: "Adresse de l'interface", kind: 'url', required: true },
		{
			key: 'login',
			label: 'Identifiants',
			kind: 'secret',
			required: true,
			env: 'NPM_LOGIN',
			help: `${LOGIN_HELP} L'utilisateur est son adresse e-mail.`
		},
		INSECURE_FIELD
	],
	schema: v.object({
		url: Http,
		login: Secret,
		insecure: v.optional(v.boolean(), false),
		severity: Severity
	}),
	docs: {
		'': "Nginx Proxy Manager (interface, port 81) : ses proxy hosts actifs qui ont un certificat, vérifiés par la carte Certificats. login : e-mail!motdepasse d'un utilisateur aux droits « voir »."
	},
	severity: 'critical',
	// La connexion elle-même : NPM refuse de mauvais identifiants.
	probe: (values) => {
		const { user, password } = splitLogin(values.login);
		return {
			url: `${values.url}/api/tokens`,
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ identity: user, secret: password }),
			insecure: values.insecure === true
		};
	}
};
