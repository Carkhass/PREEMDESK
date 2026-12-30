import { jellyfinHeaders } from '#lib/providers/jellyfin.js';
import { KeyedService, urlAndKey } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'jellyfin',
	address: 'http://192.0.2.10:8096',
	name: 'Jellyfin',
	group: 'Médias',
	help: "Flux en cours et derniers vus, avec ceux de Plex dans la même carte. Une clé d'API : Tableau de bord › Clés API.",
	fields: urlAndKey('JELLYFIN_KEY'),
	schema: KeyedService,
	docs: {
		'': "Flux Jellyfin en cours et derniers vus, réunis avec ceux de Plex dans la carte de lecture. Clé d'API : Tableau de bord › Clés API."
	},
	severity: 'critical',
	probe: (values) => ({ url: `${values.url}/System/Info`, headers: jellyfinHeaders(values.key) }),
	cards: ['plex-now']
};
