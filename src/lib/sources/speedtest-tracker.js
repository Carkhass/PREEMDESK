import { KeyedService, OPEN_FIELD } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'speedtest-tracker',
	name: 'Speedtest Tracker',
	group: 'Réseau',
	help: 'Débit Internet, testé à intervalle régulier par Speedtest Tracker : la carte Débit montre ses derniers tests.',
	fields: [
		{ key: 'url', label: 'Adresse', kind: 'url', required: true },
		{
			key: 'key',
			label: "Jeton d'API",
			kind: 'secret',
			required: true,
			env: 'SPEEDTEST_TRACKER_TOKEN',
			help: 'Créé dans Speedtest Tracker, /admin/api-tokens, avec le seul droit « Read Results ».'
		},
		OPEN_FIELD
	],
	schema: KeyedService,
	docs: {
		'': 'Speedtest Tracker : la carte DÉBIT lit ses 30 derniers tests réussis (/api/v1/results), toutes les 5 minutes au plus. key : un jeton d’API en lecture seule (droit « Read Results », créé dans /admin/api-tokens). Sans speedtest: dans le YAML, c’est lui qui donne le débit.'
	},
	probe: (values) => ({
		url: `${values.url}/api/v1/results/latest`,
		headers: { Authorization: `Bearer ${values.key}`, Accept: 'application/json' }
	}),
	cards: ['speed']
};
