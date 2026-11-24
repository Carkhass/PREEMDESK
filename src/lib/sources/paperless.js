import { KeyedService, urlAndKey } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'paperless',
	address: 'http://192.0.2.10:8000',
	name: 'Paperless-ngx',
	group: 'Médias',
	help: "Documents et ceux qui attendent d'être triés, dans les compteurs. Le jeton d'un utilisateur (Profil › Jeton d'API).",
	fields: urlAndKey('PAPERLESS_KEY'),
	schema: KeyedService,
	docs: {
		'': "Paperless-ngx (port 8000) : documents et ceux de la boîte de réception, à trier, dans la carte Compteurs. Le jeton d'un utilisateur (Profil › Jeton d'API)."
	},
	probe: (values) => ({
		url: `${values.url}/api/statistics/`,
		headers: { Authorization: `Token ${values.key}` }
	}),
	cards: ['counters'],
	metrics: ['paperless.documents', 'paperless.inbox']
};
