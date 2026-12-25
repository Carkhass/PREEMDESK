import * as v from 'valibot';
import { Http, INSECURE_FIELD, OPEN_FIELD, Secret, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'borgmatic',
	address: 'http://192.0.2.37:9996/metrics',
	name: 'Borgmatic',
	group: 'Infrastructure',
	help: 'Sauvegardes Borgmatic via son endpoint JSON ou exporteur Prometheus (`/metrics`) : dernier backup, taille et alertes.',
	fields: [
		{
			key: 'url',
			label: 'Adresse des métriques ou API',
			kind: 'url',
			required: true,
			placeholder: 'http://192.168.1.20:9996/metrics'
		},
		{
			key: 'key',
			label: 'Jeton Bearer (optionnel)',
			kind: 'secret',
			env: 'BORGMATIC_TOKEN'
		},
		INSECURE_FIELD,
		OPEN_FIELD
	],
	schema: v.object({
		url: Http,
		key: v.optional(Secret),
		insecure: v.optional(v.boolean(), false),
		href: v.optional(Http),
		severity: Severity
	}),
	docs: {
		'': 'Borgmatic : lit soit un exporteur Prometheus (`/metrics` borgmatic-exporter), soit un endpoint JSON listant les dépôts et leur dernier instantané.',
		key: 'Jeton Bearer optionnel pour protéger l’endpoint.'
	},
	severity: 'warning',
	probe: (values) => {
		/** @type {Record<string, string>} */
		const headers = values.key ? { Authorization: `Bearer ${values.key}` } : {};
		return {
			url: String(values.url).replace(/\/+$/, ''),
			headers,
			insecure: values.insecure === true
		};
	},
	machine: 'Borgmatic',
	cards: ['backups']
};
