import * as v from 'valibot';
import { Http, INSECURE_FIELD, LOGIN_HELP, OPEN_FIELD, Secret, Severity } from './common.js';
import { splitLogin } from '#lib/providers/json.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'freshrss',
	name: 'FreshRSS',
	group: 'Outils',
	help: "Les articles non lus, dans le bandeau NET//FEED, par l'API Google Reader de FreshRSS (à autoriser dans Administration › Authentification, puis un mot de passe d'API dans Profil).",
	fields: [
		{ key: 'url', label: 'Adresse', kind: 'url', required: true },
		{
			key: 'login',
			label: 'Identifiants',
			kind: 'secret',
			required: true,
			env: 'FRESHRSS_LOGIN',
			help: `L'utilisateur et son mot de passe d'API, pas celui de connexion. ${LOGIN_HELP}`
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
		'': "FreshRSS : les articles non lus défilent dans le bandeau NET//FEED, par son API Google Reader (Administration › Authentification › autoriser l'accès par API).",
		login:
			"utilisateur!motdepasse, avec le mot de passe d'API de l'utilisateur (Profil › Gestion de l'API), pas celui de connexion."
	},
	severity: 'info',
	probe: (values) => {
		const { user, password } = splitLogin(String(values.login ?? ''));
		return {
			url: `${values.url}/api/greader.php/accounts/ClientLogin`,
			method: 'POST',
			headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
			body: new URLSearchParams({ Email: user, Passwd: password }).toString(),
			insecure: values.insecure === true
		};
	},
	metrics: ['freshrss.unread']
};
