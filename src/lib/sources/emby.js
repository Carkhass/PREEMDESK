import { embyHeaders } from '#lib/providers/jellyfin.js';
import { KeyedService, urlAndKey } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'emby',
	address: 'http://192.0.2.10:8096',
	name: 'Emby',
	group: 'Médias',
	help: "Flux en cours et derniers vus, avec ceux de Plex et de Jellyfin dans la même carte. Une clé d'API : Paramètres › Avancé › Clés API.",
	fields: urlAndKey('EMBY_KEY'),
	schema: KeyedService,
	docs: {
		'': "Flux Emby en cours et derniers vus, réunis avec ceux de Plex et de Jellyfin dans la carte de lecture. Clé d'API : Paramètres › Avancé › Clés API."
	},
	severity: 'critical',
	probe: (values) => ({ url: `${values.url}/System/Info`, headers: embyHeaders(values.key) }),
	cards: ['plex-now']
};
