import { KeyedService, urlAndKey } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'prowlarr',
	address: 'http://192.0.2.10:9696',
	name: 'Prowlarr',
	group: 'Médias',
	help: 'Les indexeurs : leur état, leurs requêtes et leurs envois.',
	fields: urlAndKey('PROWLARR_KEY'),
	schema: KeyedService,
	docs: {
		'': 'Prowlarr : chaque indexeur, en échec ou non, ses requêtes et ses envois sur 7 jours, dans la carte Indexeurs ; un indexeur en échec lève une alerte.'
	},
	probe: (values) => ({
		url: `${values.url}/api/v1/system/status`,
		headers: { 'X-Api-Key': values.key }
	}),
	cards: ['indexers'],
	metrics: ['prowlarr.indexers']
};
