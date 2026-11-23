import { KeyedService, urlAndKey } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'radarr',
	address: 'http://192.0.2.10:7878',
	name: 'Radarr',
	group: 'Médias',
	help: 'Films et sorties.',
	fields: urlAndKey('RADARR_KEY'),
	schema: KeyedService,
	docs: { '': 'Films, sorties et calendrier.' },
	probe: (values) => ({
		url: `${values.url}/api/v3/system/status`,
		headers: { 'X-Api-Key': values.key }
	}),
	cards: ['counters', 'calendar', 'releases'],
	metrics: ['radarr.movies', 'radarr.wanted']
};
