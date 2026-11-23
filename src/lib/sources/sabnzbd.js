import * as v from 'valibot';
import { Http, OPEN_FIELD, Secret, Severity } from './common.js';
import { DONE_DOCS, DONE_ENTRIES, HIDE_FIELD } from './qbittorrent.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'sabnzbd',
	address: 'http://192.0.2.10:8080',
	name: 'SABnzbd',
	group: 'Médias',
	help: "Usenet : en cours, échecs et terminés, dans la carte Téléchargements. Une clé d'API : Config › Général.",
	fields: [
		HIDE_FIELD,
		{ key: 'url', label: 'Adresse', kind: 'url', required: true },
		{ key: 'key', label: "Clé d'API", kind: 'secret', required: true, env: 'SABNZBD_KEY' },
		OPEN_FIELD
	],
	schema: v.object({
		url: Http,
		key: Secret,
		href: v.optional(Http),
		severity: Severity,
		...DONE_ENTRIES
	}),
	docs: {
		'': "SABnzbd (Usenet, port 8080) : le fichier en cours et son débit, les échecs, les derniers terminés dans la carte Téléchargements. Clé d'API : Config › Général.",
		...DONE_DOCS
	},
	severity: 'warning',
	cards: ['downloads']
};
