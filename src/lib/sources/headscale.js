import * as v from 'valibot';
import { Http, INSECURE_FIELD, OPEN_FIELD, Secret, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'headscale',
	address: 'https://192.0.2.10:8080',
	name: 'Headscale',
	group: 'Réseau',
	help: "Les appareils du réseau Headscale, en ligne ou non, et leurs clés qui expirent. Une clé d'API (headscale apikeys create).",
	fields: [
		{ key: 'url', label: 'Adresse', kind: 'url', required: true },
		{ key: 'key', label: "Clé d'API", kind: 'secret', required: true, env: 'HEADSCALE_KEY' },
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
		'': "Headscale : les appareils du réseau, en ligne ou non, vus quand, et une alerte quand la clé de l'un expire dans moins de 7 jours, dans la carte Accès distant. Clé créée par headscale apikeys create."
	},
	probe: (values) => ({
		url: `${values.url}/api/v1/node`,
		headers: { Authorization: `Bearer ${values.key}` },
		insecure: values.insecure === true
	}),
	cards: ['remote'],
	metrics: ['headscale.online']
};
