import * as v from 'valibot';
import {
	basicAuthFrom,
	Http,
	INSECURE_FIELD,
	LOGIN_HELP,
	OPEN_FIELD,
	Secret,
	Severity
} from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'backrest',
	address: 'http://192.0.2.35:9898',
	name: 'Backrest (Restic)',
	group: 'Infrastructure',
	help: 'Interface web Restic : état des plans de sauvegarde, dernier instantané par plan, taille des dépôts et erreurs.',
	fields: [
		{ key: 'url', label: 'Adresse', kind: 'url', required: true },
		{
			key: 'login',
			label: 'Identifiants',
			kind: 'secret',
			env: 'BACKREST_LOGIN',
			help: `${LOGIN_HELP} Laisser vide si l’authentification Backrest est désactivée.`
		},
		INSECURE_FIELD,
		OPEN_FIELD
	],
	schema: v.object({
		url: Http,
		login: v.optional(Secret),
		insecure: v.optional(v.boolean(), false),
		href: v.optional(Http),
		severity: Severity
	}),
	docs: {
		'': 'Backrest (Restic, port 9898) : plans, derniers instantanés, volume et erreurs dans la carte Sauvegardes.',
		login:
			'Identifiants HTTP Basic au format utilisateur!motdepasse (ou ${BACKREST_LOGIN}), optionnels.'
	},
	severity: 'warning',
	probe: (values) => {
		const auth = values.login ? basicAuthFrom(String(values.login)) : undefined;
		return {
			url: `${String(values.url).replace(/\/+$/, '')}/v1.Backrest/GetSummaryDashboard`,
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				...(auth ? { Authorization: auth } : {})
			},
			body: '{}',
			insecure: values.insecure === true
		};
	},
	machine: 'Backrest',
	cards: ['backups']
};
