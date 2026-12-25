import * as v from 'valibot';
import { Http, INSECURE_FIELD, OPEN_FIELD, Secret, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'pfsense',
	address: 'https://192.168.1.1',
	name: 'pfSense',
	group: 'Réseau',
	help: 'Routeur pfSense avec l’extension pfSense-pkg-RESTAPI (v2) : statut WAN, débits, passerelles et table ARP.',
	fields: [
		{ key: 'url', label: 'Adresse', kind: 'url', required: true },
		{
			key: 'key',
			label: 'Clé d’API (X-API-Key)',
			kind: 'secret',
			required: true,
			env: 'PFSENSE_API_KEY'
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
		'': 'pfSense REST API v2 : état des passerelles, compteurs WAN et table ARP pour Box et Réseau.',
		key: 'Clé d’API pfSense RESTAPI v2 (X-API-Key).'
	},
	severity: 'critical',
	probe: (values) => ({
		url: `${String(values.url).replace(/\/+$/, '')}/api/v2/status/system`,
		headers: { 'X-API-Key': String(values.key ?? '') },
		insecure: values.insecure === true
	}),
	machine: 'pfSense',
	cards: ['router', 'speed', 'lan']
};
