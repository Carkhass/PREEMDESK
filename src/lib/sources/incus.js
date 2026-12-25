import * as v from 'valibot';
import { Http, INSECURE_FIELD, OPEN_FIELD, Secret, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'incus',
	address: 'https://192.0.2.50:8443',
	name: 'Incus / LXD',
	group: 'Infrastructure',
	help: 'Hyperviseur Incus / LXD (port 8443) : ressources de l’hôte, conteneurs/VM dans Invités et pools ZFS/Btrfs/dir dans Stockage.',
	fields: [
		{ key: 'url', label: 'Adresse', kind: 'url', required: true },
		{
			key: 'key',
			label: 'Jeton TLS ou Bearer (optionnel)',
			kind: 'secret',
			env: 'INCUS_TOKEN',
			help: 'Requis si un proxy Bearer protège l’API Incus 1.0.'
		},
		INSECURE_FIELD,
		OPEN_FIELD
	],
	schema: v.object({
		url: Http,
		key: v.optional(Secret),
		insecure: v.optional(v.boolean(), true),
		href: v.optional(Http),
		severity: Severity
	}),
	docs: {
		'': 'Incus / LXD (/1.0) : hôte, instances (conteneurs et VM) et pools de stockage.',
		key: 'Jeton Bearer optionnel devant un reverse proxy.'
	},
	severity: 'critical',
	probe: (values) => {
		/** @type {Record<string, string>} */
		const headers = values.key ? { Authorization: `Bearer ${values.key}` } : {};
		return {
			url: `${String(values.url).replace(/\/+$/, '')}/1.0`,
			headers,
			insecure: values.insecure !== false
		};
	},
	machine: 'Incus',
	cards: ['node', 'guests', 'storage']
};
