import * as v from 'valibot';
import { basicAuth, Http, INSECURE_FIELD, OPEN_FIELD, Secret, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'uptimekuma',
	address: 'http://192.0.2.10:3001',
	name: 'Uptime Kuma',
	group: 'Infrastructure',
	help: "L'état de chaque sonde et son temps de réponse, dans la carte Disponibilité. Une clé d'API (Settings › API Keys).",
	fields: [
		{ key: 'url', label: 'Adresse', kind: 'url', required: true },
		{ key: 'key', label: "Clé d'API", kind: 'secret', required: true, env: 'UPTIMEKUMA_KEY' },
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
		'': "Uptime Kuma (port 3001) : l'état de chaque sonde et son temps de réponse, lus dans ses métriques (/metrics) avec une clé d'API, dans la carte Disponibilité ; une sonde en panne lève une alerte."
	},
	probe: (values) => ({
		url: `${values.url}/metrics`,
		headers: { Authorization: basicAuth('', values.key) },
		insecure: values.insecure === true
	}),
	cards: ['uptime'],
	metrics: ['uptimekuma.up']
};
