import * as v from 'valibot';
import { Http, INSECURE_FIELD, OPEN_FIELD, Secret, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'miniflux',
	address: 'http://192.0.2.10:8080',
	name: 'Miniflux',
	group: 'Outils',
	help: "Les articles non lus, dans le bandeau NET//FEED. Un jeton d'API (Paramètres › Clés d'API).",
	fields: [
		{ key: 'url', label: 'Adresse', kind: 'url', required: true },
		{ key: 'key', label: "Jeton d'API", kind: 'secret', required: true, env: 'MINIFLUX_KEY' },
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
		'': "Miniflux : les articles non lus défilent dans le bandeau NET//FEED, mêlés flux par flux, avec les flux de feeds:. Un jeton d'API (Paramètres › Clés d'API)."
	},
	severity: 'info',
	probe: (values) => ({
		url: `${values.url}/v1/me`,
		headers: { 'X-Auth-Token': values.key },
		insecure: values.insecure === true
	}),
	metrics: ['miniflux.unread']
};
