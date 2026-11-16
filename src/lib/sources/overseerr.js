import { KeyedService, urlAndKey } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'overseerr',
	name: 'Overseerr',
	group: 'Médias',
	help: 'Requêtes en attente.',
	fields: urlAndKey('OVERSEERR_KEY'),
	schema: KeyedService,
	docs: { '': 'Requêtes en attente.' },
	probe: (values) => ({
		url: `${values.url}/api/v1/request/count`,
		headers: { 'X-Api-Key': values.key }
	}),
	cards: ['counters'],
	metrics: ['overseerr.pending', 'overseerr.total']
};
