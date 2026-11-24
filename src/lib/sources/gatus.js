import * as v from 'valibot';
import { splitLogin } from '#lib/providers/json.js';
import { basicAuth, Http, INSECURE_FIELD, LOGIN_HELP, OPEN_FIELD, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'gatus',
	address: 'http://192.0.2.10:8080',
	name: 'Gatus',
	group: 'Infrastructure',
	help: "L'état de chaque sonde et son temps de réponse, dans la carte Disponibilité. Sans clé, sauf derrière une authentification basique.",
	fields: [
		{ key: 'url', label: 'Adresse', kind: 'url', required: true },
		{
			key: 'login',
			label: 'Identifiants (authentification basique)',
			kind: 'secret',
			env: 'GATUS_LOGIN',
			help: `${LOGIN_HELP} Seulement si Gatus en demande.`
		},
		INSECURE_FIELD,
		OPEN_FIELD
	],
	schema: v.object({
		url: Http,
		login: v.optional(v.pipe(v.string(), v.nonEmpty())),
		insecure: v.optional(v.boolean(), false),
		href: v.optional(Http),
		severity: Severity
	}),
	docs: {
		'': "Gatus : l'état de chaque sonde (son dernier résultat) et son temps de réponse, lus dans /api/v1/endpoints/statuses, dans la carte Disponibilité ; une sonde en panne lève une alerte. login : utilisateur!motdepasse, si Gatus est derrière une authentification basique."
	},
	probe: (values) => {
		const login = values.login ? splitLogin(values.login) : null;
		return {
			url: `${values.url}/api/v1/endpoints/statuses`,
			...(login ? { headers: { Authorization: basicAuth(login.user, login.password) } } : {}),
			insecure: values.insecure === true
		};
	},
	cards: ['uptime'],
	metrics: ['gatus.up']
};
