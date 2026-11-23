import { KeyedService, urlAndKey } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'sonarr',
	address: 'http://192.0.2.10:8989',
	name: 'Sonarr',
	group: 'Médias',
	help: 'Séries et sorties.',
	fields: urlAndKey('SONARR_KEY'),
	schema: KeyedService,
	docs: { '': 'Séries, sorties et calendrier.' },
	probe: (values) => ({
		url: `${values.url}/api/v3/system/status`,
		headers: { 'X-Api-Key': values.key }
	}),
	cards: ['counters', 'calendar', 'releases'],
	metrics: ['sonarr.series', 'sonarr.wanted']
};
