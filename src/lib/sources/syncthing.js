import * as v from 'valibot';
import { Http, INSECURE_FIELD, OPEN_FIELD, Secret, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'syncthing',
	address: 'http://192.0.2.40:8384',
	name: 'Syncthing',
	group: 'Infrastructure',
	help: 'Dossiers synchronisés, avancement %, pairs actifs, conflits et débits en direct dans la carte Fichiers // Sync & S3.',
	fields: [
		{ key: 'url', label: 'Adresse', kind: 'url', required: true },
		{
			key: 'key',
			label: 'Clé d’API',
			kind: 'secret',
			required: true,
			env: 'SYNCTHING_API_KEY',
			help: 'Dans Actions → Paramètres → Clé d’API.'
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
		'': 'Syncthing (port 8384) : dossiers, pourcentage de synchronisation, conflits et pairs connectés.',
		key: 'Clé d’API Syncthing (en-tête X-API-Key).'
	},
	severity: 'warning',
	probe: (values) => ({
		url: `${String(values.url).replace(/\/+$/, '')}/rest/system/status`,
		headers: { 'X-API-Key': String(values.key ?? '') },
		insecure: values.insecure === true
	}),
	machine: 'Syncthing',
	cards: ['sync']
};
