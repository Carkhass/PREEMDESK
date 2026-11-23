import * as v from 'valibot';
import { Http, INSECURE_FIELD, Secret, Severity, urlAndKey } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'portainer',
	address: 'https://192.0.2.10:9443',
	name: 'Portainer',
	group: 'Infrastructure',
	help: 'Conteneurs Docker et leurs débits.',
	fields: [
		...urlAndKey('PORTAINER_KEY'),
		INSECURE_FIELD,
		{ key: 'ignore', label: 'Conteneurs à ignorer', kind: 'list' }
	],
	schema: v.object({
		url: Http,
		key: Secret,
		insecure: v.optional(v.boolean(), false),
		ignore: v.optional(v.array(v.string())),
		href: v.optional(Http),
		severity: Severity
	}),
	docs: {
		'': 'Conteneurs Docker et leurs débits.',
		ignore: "Conteneurs à ignorer : ceux qu'on arrête exprès."
	},
	severity: 'critical',
	probe: (values) => ({
		url: `${values.url}/api/endpoints`,
		headers: { 'X-API-Key': values.key },
		insecure: values.insecure === true
	}),
	machine: 'hôte Docker',
	cards: ['containers'],
	metrics: ['portainer.containers']
};
