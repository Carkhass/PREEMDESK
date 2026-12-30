import * as v from 'valibot';
import { splitLogin } from '#lib/providers/json.js';
import { basicAuth, Http, INSECURE_FIELD, LOGIN_HELP, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'traefik',
	address: 'http://192.0.2.10:8080',
	name: 'Traefik',
	group: 'Réseau',
	help: 'Ses routeurs en TLS, dans la carte Certificats. Son API (api.insecure, ou le routeur api@internal derrière une authentification basique).',
	fields: [
		{ key: 'url', label: "Adresse de l'API", kind: 'url', required: true },
		{
			key: 'login',
			label: 'Identifiants (authentification basique)',
			kind: 'secret',
			env: 'TRAEFIK_LOGIN',
			help: `${LOGIN_HELP} Seulement si l'API est derrière une authentification basique.`
		},
		INSECURE_FIELD
	],
	schema: v.object({
		url: Http,
		login: v.optional(v.pipe(v.string(), v.nonEmpty())),
		insecure: v.optional(v.boolean(), false),
		severity: Severity
	}),
	docs: {
		'': "Traefik : les hôtes de ses routeurs HTTP en TLS (Host(...) de leur règle), lus dans son API (/api/http/routers), vérifiés par la carte Certificats. login : utilisateur!motdepasse, si l'API est derrière une authentification basique."
	},
	severity: 'critical',
	probe: (values) => {
		const login = values.login ? splitLogin(values.login) : null;
		return {
			url: `${values.url}/api/overview`,
			...(login ? { headers: { Authorization: basicAuth(login.user, login.password) } } : {}),
			insecure: values.insecure === true
		};
	}
};
