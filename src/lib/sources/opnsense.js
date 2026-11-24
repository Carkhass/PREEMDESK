import * as v from 'valibot';
import { basicAuth, Http, INSECURE_FIELD, OPEN_FIELD, Secret, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'opnsense',
	address: 'https://192.0.2.1',
	name: 'OPNsense',
	group: 'Réseau',
	help: "La ligne, son débit, les appareils du réseau et la température, dans la carte BOX. Une clé d'API (Système › Accès › Utilisateurs), d'un utilisateur aux seuls droits de lecture des diagnostics et des passerelles.",
	fields: [
		{ key: 'url', label: 'Adresse', kind: 'url', required: true },
		{ key: 'key', label: 'Clé', kind: 'secret', required: true, env: 'OPNSENSE_KEY' },
		{ key: 'secret', label: 'Secret', kind: 'secret', required: true, env: 'OPNSENSE_SECRET' },
		INSECURE_FIELD,
		OPEN_FIELD
	],
	schema: v.object({
		url: Http,
		key: Secret,
		secret: Secret,
		insecure: v.optional(v.boolean(), false),
		href: v.optional(Http),
		severity: Severity
	}),
	docs: {
		'': "OPNsense, dans la carte BOX : la ligne (passerelles), son débit (compteurs de l'interface WAN, entre deux relevés), les appareils (table ARP), la température. Ligne coupée : alerte critique.",
		key: "La clé d'API, créée avec son secret dans Système › Accès › Utilisateurs.",
		secret: "Le secret de la clé d'API."
	},
	severity: 'critical',
	probe: (values) => ({
		url: `${values.url}/api/diagnostics/traffic/interface`,
		headers: { Authorization: basicAuth(String(values.key ?? ''), String(values.secret ?? '')) },
		insecure: values.insecure === true
	}),
	cards: ['router']
};
