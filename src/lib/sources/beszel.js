import * as v from 'valibot';
import { splitLogin } from '#lib/providers/json.js';
import { Http, INSECURE_FIELD, LOGIN_HELP, OPEN_FIELD, Secret, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'beszel',
	address: 'http://192.0.2.10:8090',
	name: 'Beszel',
	group: 'Infrastructure',
	help: 'Une machine que surveille Beszel, dans la carte Hyperviseur : CPU, mémoire, disque, température, réseau, charge. Une source par machine, par son nom dans Beszel. Un compte du hub suffit (même sans droits d’administration).',
	fields: [
		{ key: 'url', label: 'Adresse du hub', kind: 'url', required: true },
		{
			key: 'login',
			label: 'Identifiants',
			kind: 'secret',
			required: true,
			env: 'BESZEL_LOGIN',
			help: `${LOGIN_HELP} L'utilisateur est son adresse e-mail.`
		},
		{
			key: 'system',
			label: 'Machine',
			kind: 'text',
			help: 'Son nom dans Beszel ; vide : la première.'
		},
		INSECURE_FIELD,
		OPEN_FIELD
	],
	schema: v.object({
		url: Http,
		login: Secret,
		system: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(80))),
		insecure: v.optional(v.boolean(), false),
		href: v.optional(Http),
		severity: Severity
	}),
	docs: {
		'': "Beszel (hub, port 8090) : une machine qu'il surveille, dans la carte Hyperviseur (CPU, mémoire et disque en %, température, réseau, charge). login : e-mail!motdepasse d'un compte du hub.",
		system: 'Le nom de la machine dans Beszel ; absent : la première. Une source par machine.'
	},
	// La connexion elle-même : le hub refuse de mauvais identifiants.
	probe: (values) => {
		const { user, password } = splitLogin(values.login);
		return {
			url: `${values.url}/api/collections/users/auth-with-password`,
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ identity: user, password }),
			insecure: values.insecure === true
		};
	},
	cards: ['node']
};
