import { t } from '#lib/i18n/t.js';
import * as v from 'valibot';
import { Http, INSECURE_FIELD, OPEN_FIELD, Secret, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'truenas',
	address: 'https://192.0.2.10',
	name: 'TrueNAS',
	group: 'Infrastructure',
	help: 'NAS TrueNAS (SCALE, Community Edition 25.04 et plus) : pools, disques, applications et VM, avec un historique tenu par Preemdesk. Une clé d’API d’un utilisateur en lecture seule (rôle Read-only Admin) suffit. En https : TrueNAS révoque une clé reçue en clair.',
	fields: [
		{ key: 'url', label: 'Adresse', kind: 'url', required: true },
		{ key: 'key', label: "Clé d'API", kind: 'secret', required: true, env: 'TRUENAS_KEY' },
		INSECURE_FIELD,
		OPEN_FIELD
	],
	schema: v.object({
		url: v.pipe(
			Http,
			v.regex(/^https:\/\//i, () =>
				t('TrueNAS exige https : il révoque une clé d’API reçue en clair')
			)
		),
		key: Secret,
		insecure: v.optional(v.boolean(), false),
		href: v.optional(Http),
		severity: Severity
	}),
	docs: {
		'': 'NAS TrueNAS (25.04 et plus), par son API JSON-RPC sur WebSocket : pools, disques, applications et VM. key : clé d’un utilisateur en lecture seule.',
		url: 'Adresse de TrueNAS, en https (une clé envoyée en clair est révoquée par TrueNAS).',
		insecure: 'Accepter le certificat auto-signé de TrueNAS.'
	},
	severity: 'critical',
	// Le test passe par le WebSocket : il est dans truenas.server.js.
	machine: 'TrueNAS',
	cards: ['node', 'guests', 'storage', 'traffic']
};
