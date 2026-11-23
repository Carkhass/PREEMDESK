import { KeyedService, urlAndKey } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'immich',
	address: 'http://192.0.2.10:2283',
	name: 'Immich',
	group: 'Médias',
	help: "Photos, vidéos et place prise, dans les compteurs. Une clé d'API d'un administrateur, avec la seule permission server.statistics.",
	fields: urlAndKey('IMMICH_KEY'),
	schema: KeyedService,
	docs: {
		'': "Immich (port 2283) : photos, vidéos et place prise, dans la carte Compteurs. Les statistiques du serveur sont réservées aux administrateurs : une clé d'API d'un administrateur, avec la seule permission server.statistics."
	},
	probe: (values) => ({
		url: `${values.url}/api/server/statistics`,
		headers: { 'x-api-key': values.key }
	}),
	cards: ['counters'],
	metrics: ['immich.photos', 'immich.videos', 'immich.usage']
};
