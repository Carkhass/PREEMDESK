import * as v from 'valibot';
import { Http, INSECURE_FIELD, OPEN_FIELD, Secret, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'woodpecker',
	address: 'https://ci.example.com',
	name: 'Woodpecker CI',
	group: 'Outils',
	help: 'Pipelines Woodpecker CI récents et échecs sur 24h dans la carte Automatisations // CI.',
	fields: [
		{ key: 'url', label: 'Adresse Woodpecker', kind: 'url', required: true },
		{
			key: 'key',
			label: 'Jeton d’API',
			kind: 'secret',
			required: true,
			env: 'WOODPECKER_TOKEN',
			help: 'Jeton personnel dans Profil → Jeton personnel.'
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
		'': 'Woodpecker CI : dépôts actifs et derniers pipelines dans la carte Automatisations // CI.',
		key: 'Jeton Bearer personnel Woodpecker.'
	},
	severity: 'warning',
	probe: (values) => ({
		url: `${String(values.url).replace(/\/+$/, '')}/api/user`,
		headers: { Authorization: `Bearer ${values.key}` },
		insecure: values.insecure === true
	}),
	machine: 'Woodpecker CI',
	cards: ['automations']
};
