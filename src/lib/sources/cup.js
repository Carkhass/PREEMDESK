import * as v from 'valibot';
import { Http, OPEN_FIELD, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'cup',
	address: 'http://192.0.2.10:8000',
	name: 'Cup',
	group: 'Infrastructure',
	help: 'Les images Docker en retard et leurs versions, dans la carte Mises à jour (Cup lancé en serveur : cup serve).',
	fields: [{ key: 'url', label: 'Adresse', kind: 'url', required: true }, OPEN_FIELD],
	schema: v.object({ url: Http, href: v.optional(Http), severity: Severity }),
	docs: {
		'': 'Cup en serveur (cup serve, port 8000) : les images dont une version plus récente existe, avec l’écart (majeure, mineure, correctif, image refaite), dans la carte Mises à jour.'
	},
	severity: 'info',
	probe: (values) => ({ url: `${values.url}/api/v3/json` }),
	cards: ['updates']
};
