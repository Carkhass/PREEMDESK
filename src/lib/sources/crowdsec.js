import * as v from 'valibot';
import { Http, INSECURE_FIELD, OPEN_FIELD, Secret, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'crowdsec',
	address: 'http://192.0.2.10:8080',
	name: 'CrowdSec',
	group: 'Réseau',
	help: 'Les adresses bannies chez soi et le scénario qui les a prises, dans la carte Sécurité. Une clé de bouncer, en lecture seule : cscli bouncers add preemdesk.',
	fields: [
		{ key: 'url', label: "Adresse de l'API locale", kind: 'url', required: true },
		{ key: 'key', label: 'Clé de bouncer', kind: 'secret', required: true, env: 'CROWDSEC_KEY' },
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
		'': 'CrowdSec : les décisions de son API locale (port 8080, /v1/decisions), celles prises chez soi (scénarios et cscli), sans la liste communautaire, dans la carte Sécurité. key : une clé de bouncer (cscli bouncers add preemdesk), qui ne fait que lire.'
	},
	probe: (values) => ({
		url: `${values.url}/v1/decisions?origins=crowdsec,cscli`,
		headers: { 'X-Api-Key': values.key },
		insecure: values.insecure === true
	}),
	cards: ['security'],
	metrics: ['crowdsec.bans'],
	// Son adresse est une API : le titre de la carte ne suit que `href`.
	page: false
};
