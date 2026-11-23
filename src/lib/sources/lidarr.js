import { KeyedService, urlAndKey } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'lidarr',
	address: 'http://192.0.2.10:8686',
	name: 'Lidarr',
	group: 'Médias',
	help: 'Albums et sorties.',
	fields: urlAndKey('LIDARR_KEY'),
	schema: KeyedService,
	docs: { '': 'Albums, sorties et calendrier.' },
	probe: (values) => ({
		url: `${values.url}/api/v1/system/status`,
		headers: { 'X-Api-Key': values.key }
	}),
	cards: ['counters', 'calendar', 'releases'],
	metrics: ['lidarr.albums', 'lidarr.wanted']
};
