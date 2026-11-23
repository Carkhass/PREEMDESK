import * as v from 'valibot';
import { Http, OPEN_FIELD, Secret, Severity } from './common.js';
import { DONE_DOCS, DONE_ENTRIES, HIDE_FIELD } from './qbittorrent.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'deluge',
	address: 'http://192.0.2.10:8112',
	name: 'Deluge',
	group: 'Médias',
	help: 'Torrents en cours, bloqués et terminés, dans la carte Téléchargements. Le mot de passe de son interface web.',
	fields: [
		HIDE_FIELD,
		{ key: 'url', label: 'Adresse', kind: 'url', required: true },
		{
			key: 'key',
			label: 'Mot de passe',
			kind: 'secret',
			required: true,
			env: 'DELUGE_PASSWORD',
			help: 'Celui de l’interface web de Deluge (deluge par défaut).'
		},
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
		'': 'Deluge par son interface web (port 8112) : torrents en cours, bloqués et terminés dans la carte Téléchargements, et l’alerte des téléchargements bloqués.',
		key: 'Le mot de passe de l’interface web de Deluge.',
		...DONE_DOCS
	},
	severity: 'warning',
	cards: ['downloads']
};
