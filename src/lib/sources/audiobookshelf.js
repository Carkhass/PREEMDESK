import { KeyedService, urlAndKey } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'audiobookshelf',
	address: 'http://192.0.2.10:13378',
	name: 'Audiobookshelf',
	group: 'Médias',
	help: "Livres audio : leur nombre, et ceux qu'on écoute dans la carte de lecture en cours (clé d'un administrateur pour ces derniers).",
	fields: urlAndKey('AUDIOBOOKSHELF_KEY'),
	schema: KeyedService,
	docs: {
		'': "Livres audio : leur nombre dans les compteurs ; avec la clé d'un administrateur, ceux qu'on écoute dans la carte de lecture en cours (/api/users/online)."
	},
	probe: (values) => ({
		url: `${values.url}/api/libraries`,
		headers: { Authorization: `Bearer ${values.key}` }
	}),
	cards: ['counters', 'plex-now'],
	metrics: ['audiobookshelf.books']
};
