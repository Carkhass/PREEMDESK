import { KeyedService, urlAndKey } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'audiobookshelf',
	name: 'Audiobookshelf',
	group: 'Médias',
	help: 'Livres audio.',
	fields: urlAndKey('AUDIOBOOKSHELF_KEY'),
	schema: KeyedService,
	docs: { '': 'Livres audio.' },
	probe: (values) => ({
		url: `${values.url}/api/libraries`,
		headers: { Authorization: `Bearer ${values.key}` }
	}),
	cards: ['counters'],
	metrics: ['audiobookshelf.books']
};
