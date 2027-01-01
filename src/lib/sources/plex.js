import { plexHeaders } from '#lib/providers/plex.js';
import { KeyedService, urlAndKey } from './common.js';

const TOKEN_HELP =
	"Le jeton X-Plex-Token : dans Plex Web, ⋯ sur un film › Infos › Voir le XML, il est à la fin de l'adresse ouverte.";

/** @type {import('./common.js').Source} */
export default {
	id: 'plex',
	address: 'http://192.0.2.10:32400',
	name: 'Plex',
	group: 'Médias',
	help: `Flux Plex en cours et derniers vus, sans Tautulli (avec Tautulli, c'est lui qui sert la carte).`,
	fields: urlAndKey('PLEX_TOKEN').map((field) =>
		field.key === 'key' ? { ...field, label: 'Jeton Plex', help: TOKEN_HELP } : field
	),
	schema: KeyedService,
	docs: {
		'': `Flux Plex en cours et derniers vus, lus sur le serveur Plex (port 32400), pour qui n'a pas Tautulli ; avec Tautulli, c'est lui qui sert la carte. ${TOKEN_HELP}`
	},
	severity: 'critical',
	probe: (values) => ({ url: `${values.url}/status/sessions`, headers: plexHeaders(values.key) }),
	cards: ['plex-now']
};
