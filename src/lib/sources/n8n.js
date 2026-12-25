import * as v from 'valibot';
import { Http, INSECURE_FIELD, OPEN_FIELD, Secret, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'n8n',
	address: 'http://192.0.2.45:5678',
	name: 'n8n',
	group: 'Outils',
	help: 'Workflows actifs, exécutions récentes et échecs sur 24h dans la carte Automatisations // CI.',
	fields: [
		{ key: 'url', label: 'Adresse n8n', kind: 'url', required: true },
		{
			key: 'key',
			label: 'Clé d’API',
			kind: 'secret',
			required: true,
			env: 'N8N_API_KEY',
			help: 'Settings → n8n API → Create API key.'
		},
		INSECURE_FIELD,
		OPEN_FIELD
	],
	schema: v.object({
		url: Http,
		key: Secret,
		insecure: v.optional(v.boolean(), false),
		href: v.optional(Http),
		severity: Severity
	}),
	docs: {
		'': 'n8n (port 5678) : workflows publiés, dernières exécutions et erreurs dans la carte Automatisations // CI.',
		key: 'Clé d’API n8n (en-tête X-N8N-API-KEY).'
	},
	severity: 'warning',
	probe: (values) => ({
		url: `${String(values.url).replace(/\/+$/, '')}/api/v1/workflows?limit=1`,
		headers: { 'X-N8N-API-KEY': String(values.key ?? '') },
		insecure: values.insecure === true
	}),
	machine: 'n8n',
	cards: ['automations']
};
