import { KeyedService, urlAndKey } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'overseerr',
	address: 'http://192.0.2.10:5055',
	name: 'Seerr (Overseerr, Jellyseerr)',
	group: 'Médias',
	help: "Les demandes : en attente et récentes dans la carte Demandes, leur nombre dans les Compteurs. Une clé d'API : Paramètres › Général.",
	fields: urlAndKey('OVERSEERR_KEY'),
	schema: KeyedService,
	docs: {
		'': 'Seerr, Overseerr ou Jellyseerr (même API) : la carte Demandes (en attente et récentes, chacune mène à sa fiche) et le nombre de demandes dans les Compteurs.'
	},
	probe: (values) => ({
		url: `${values.url}/api/v1/request/count`,
		headers: { 'X-Api-Key': values.key }
	}),
	cards: ['counters', 'requests'],
	metrics: ['overseerr.pending', 'overseerr.total']
};
