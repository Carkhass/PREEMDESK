import { KeyedService, urlAndKey } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'tautulli',
	address: 'http://192.0.2.10:8181',
	name: 'Tautulli',
	group: 'Médias',
	help: 'Flux Plex en cours et historique.',
	fields: urlAndKey('TAUTULLI_KEY'),
	schema: KeyedService,
	docs: { '': 'Flux Plex en cours et historique.' },
	severity: 'warning',
	probe: (values) => ({
		url: `${values.url}/api/v2?apikey=${encodeURIComponent(values.key)}&cmd=get_server_info`
	}),
	cards: ['plex-now']
};
