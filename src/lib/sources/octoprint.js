import * as v from 'valibot';
import { Http, INSECURE_FIELD, OPEN_FIELD, Secret, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'octoprint',
	address: 'http://192.0.2.26:5000',
	name: 'OctoPrint',
	group: 'Maison',
	help: 'Imprimante 3D pilotée par OctoPrint : tâche en cours, avancement, temps restant, températures et webcam.',
	fields: [
		{
			key: 'url',
			label: 'Adresse OctoPrint',
			kind: 'url',
			required: true,
			placeholder: 'http://192.168.1.82:5000'
		},
		{
			key: 'key',
			label: 'Clé d’API',
			kind: 'secret',
			required: true,
			env: 'OCTOPRINT_API_KEY',
			help: 'Dans OctoPrint › Paramètres › Clé d’API.'
		},
		INSECURE_FIELD,
		OPEN_FIELD
	],
	schema: v.object({
		url: Http,
		key: Secret,
		insecure: v.optional(v.boolean()),
		href: v.optional(Http),
		severity: Severity
	}),
	docs: {
		'': 'Imprimante OctoPrint (/api/job et /api/printer) pour la carte Impression 3D.',
		key: 'Clé d’API OctoPrint envoyée dans X-Api-Key.'
	},
	probe: ({ url, key, insecure }) => ({
		url: `${url.replace(/\/+$/, '')}/api/version`,
		headers: { 'X-Api-Key': String(key) },
		insecure: Boolean(insecure)
	}),
	severity: 'warning',
	cards: ['printer3d']
};
