import * as v from 'valibot';
import { Http, INSECURE_FIELD, OPEN_FIELD, Secret, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'xcpng',
	address: 'https://xo.example.com',
	name: 'XCP-ng (Xen Orchestra)',
	group: 'Infrastructure',
	help: 'Pool XCP-ng via l’API REST de Xen Orchestra : hôtes, VM et SR de stockage.',
	fields: [
		{ key: 'url', label: 'Adresse Xen Orchestra', kind: 'url', required: true },
		{
			key: 'key',
			label: 'Jeton d’API XO',
			kind: 'secret',
			required: true,
			env: 'XO_TOKEN',
			help: 'Jeton d’authentification Xen Orchestra (/rest/v0, cookie authenticationToken).'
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
		'': 'XCP-ng via Xen Orchestra (/rest/v0) : hôte principal, VM et dépôts SR.',
		key: 'Jeton Xen Orchestra (envoyé en cookie authenticationToken et Bearer).'
	},
	severity: 'critical',
	probe: (values) => ({
		url: `${String(values.url).replace(/\/+$/, '')}/rest/v0/hosts`,
		headers: {
			Cookie: `authenticationToken=${values.key}`,
			Authorization: `Bearer ${values.key}`
		},
		insecure: values.insecure === true
	}),
	machine: 'XCP-ng',
	cards: ['node', 'guests', 'storage']
};
