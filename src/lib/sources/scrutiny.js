import * as v from 'valibot';
import { Http, INSECURE_FIELD, OPEN_FIELD, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'scrutiny',
	address: 'http://192.0.2.10:8080',
	name: 'Scrutiny',
	group: 'Infrastructure',
	help: "L'état SMART et la température de chaque disque, dans la carte Stockage : pour une machine Linux ou OpenMediaVault, que ni Proxmox ni Unraid ne surveille. Sans clé.",
	fields: [
		{ key: 'url', label: 'Adresse', kind: 'url', required: true },
		INSECURE_FIELD,
		OPEN_FIELD
	],
	schema: v.object({
		url: Http,
		insecure: v.optional(v.boolean(), false),
		href: v.optional(Http),
		severity: Severity
	}),
	docs: {
		'': "Scrutiny (port 8080) : l'état SMART de chaque disque, son modèle et sa température, lus dans /api/summary, dans la carte Stockage ; un disque en défaut (SMART, ou les seuils de Scrutiny) lève une alerte critique."
	},
	probe: (values) => ({ url: `${values.url}/api/summary`, insecure: values.insecure === true }),
	cards: ['storage']
};
