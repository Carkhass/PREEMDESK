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
	id: 'kopia',
	address: 'https://192.0.2.36:51515',
	name: 'Kopia Server',
	group: 'Infrastructure',
	help: 'Sauvegardes Kopia : âge du dernier instantané par source, volume des données et erreurs de tâche.',
	fields: [
		{ key: 'url', label: 'Adresse', kind: 'url', required: true },
		{
			key: 'login',
			label: 'Identifiants',
			kind: 'secret',
			required: true,
			env: 'KOPIA_LOGIN',
			help: LOGIN_HELP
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
		'': 'Kopia Server (port 51515) : sources suivies, dernier instantané et état du dépôt dans la carte Sauvegardes.',
		login: 'Identifiants serveur Kopia au format utilisateur!motdepasse (${KOPIA_LOGIN}).'
	},
	severity: 'warning',
	probe: (values) => {
		const auth = basicAuthFrom(String(values.login ?? ''));
		/** @type {Record<string, string>} */
		const headers = auth ? { Authorization: auth } : {};
		return {
			url: `${String(values.url).replace(/\/+$/, '')}/api/v1/sources`,
			headers,
			insecure: values.insecure === true
		};
	},
	machine: 'Kopia',
	cards: ['backups']
};
