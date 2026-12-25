import * as v from 'valibot';
import { Http, INSECURE_FIELD, OPEN_FIELD, Secret, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'gitlab',
	address: 'https://gitlab.example.com',
	name: 'GitLab CI',
	group: 'Outils',
	help: 'Pipelines CI/CD récents, statut des runners et échecs sur 24h dans la carte Automatisations // CI.',
	fields: [
		{ key: 'url', label: 'Adresse GitLab', kind: 'url', required: true },
		{
			key: 'key',
			label: 'Jeton d’API',
			kind: 'secret',
			required: true,
			env: 'GITLAB_TOKEN',
			help: 'Personal ou Project Access Token avec portée read_api.'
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
		'': 'GitLab CI : pipelines récents par projet et runners disponibles dans la carte Automatisations // CI.',
		key: 'Personal Access Token GitLab (read_api, en-tête PRIVATE-TOKEN).'
	},
	severity: 'warning',
	probe: (values) => ({
		url: `${String(values.url).replace(/\/+$/, '')}/api/v4/projects?membership=true&simple=true&per_page=1`,
		headers: { 'PRIVATE-TOKEN': String(values.key ?? '') },
		insecure: values.insecure === true
	}),
	machine: 'GitLab CI',
	cards: ['automations']
};
