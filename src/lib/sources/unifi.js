import * as v from 'valibot';
import { Http, INSECURE_FIELD, OPEN_FIELD, Secret, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'unifi',
	address: 'https://192.0.2.1',
	name: 'UniFi',
	group: 'Réseau',
	help: "La ligne, son débit, les appareils connectés et le Wi-Fi, dans la carte Box. Une console UniFi OS (UDM, UCG, Cloud Key) et une clé d'API locale (Paramètres › Plan de contrôle › Intégrations).",
	fields: [
		{ key: 'url', label: 'Adresse de la console', kind: 'url', required: true },
		{ key: 'key', label: "Clé d'API", kind: 'secret', required: true, env: 'UNIFI_KEY' },
		{
			key: 'site',
			label: 'Site',
			kind: 'text',
			help: 'Son identifiant court ; default par défaut.'
		},
		INSECURE_FIELD,
		OPEN_FIELD
	],
	schema: v.object({
		url: Http,
		key: Secret,
		site: v.optional(v.string()),
		insecure: v.optional(v.boolean(), false),
		href: v.optional(Http),
		severity: Severity
	}),
	docs: {
		'': "UniFi, sur une console UniFi OS, dans la carte Box : la ligne, son débit, les appareils connectés (Wi-Fi compris), la passerelle. Ligne coupée : alerte critique. Une clé d'API locale (Paramètres › Plan de contrôle › Intégrations).",
		site: "L'identifiant court du site UniFi, celui de l'adresse de son interface. Absent : default."
	},
	severity: 'critical',
	probe: (values) => ({
		url: `${values.url}/proxy/network/api/s/${encodeURIComponent(values.site || 'default')}/stat/health`,
		headers: { 'X-API-KEY': values.key },
		insecure: values.insecure === true
	}),
	cards: ['router', 'lan']
};
