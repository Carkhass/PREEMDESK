import { KeyedService, urlAndKey } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'silo',
	address: 'http://192.0.2.10:8090',
	name: 'Silo',
	group: 'Médias',
	help: "Flux en cours et derniers vus, avec ceux de Plex, de Jellyfin et d'Emby dans la même carte. L'adresse de Silo lui-même, pas celle de son port pour les applis Jellyfin. Une clé d'API limitée au droit admin:monitor:read.",
	fields: urlAndKey('SILO_KEY'),
	schema: KeyedService,
	docs: {
		'': "Flux Silo en cours et derniers vus, réunis avec ceux de Plex, de Jellyfin et d'Emby dans la carte de lecture. Clé d'API limitée au droit admin:monitor:read ; adresse de Silo lui-même (port 8090), pas celle de son port pour les applis Jellyfin."
	},
	severity: 'critical',
	cards: ['plex-now']
};
