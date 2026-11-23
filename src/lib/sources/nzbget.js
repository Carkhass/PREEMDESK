import * as v from 'valibot';
import { Http, OPEN_FIELD, LOGIN_HELP, Secret, Severity } from './common.js';
import { DONE_DOCS, DONE_ENTRIES, HIDE_FIELD } from './qbittorrent.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'nzbget',
	address: 'http://192.0.2.10:6789',
	name: 'NZBGet',
	group: 'Médias',
	help: 'Usenet : en cours, échecs et terminés, dans la carte Téléchargements.',
	fields: [
		HIDE_FIELD,
		{ key: 'url', label: 'Adresse', kind: 'url', required: true },
		{
			key: 'login',
			label: 'Identifiants',
			kind: 'secret',
			required: true,
			env: 'NZBGET_LOGIN',
			help: `Ceux de son interface (ControlUsername, ControlPassword). ${LOGIN_HELP}`
		},
		OPEN_FIELD
	],
	schema: v.object({
		url: Http,
		login: Secret,
		href: v.optional(Http),
		severity: Severity,
		...DONE_ENTRIES
	}),
	docs: {
		'': 'NZBGet (Usenet, port 6789) : le fichier en cours et son débit, les échecs, les derniers terminés dans la carte Téléchargements.',
		login: 'utilisateur!motdepasse de son interface (ControlUsername, ControlPassword).',
		...DONE_DOCS
	},
	severity: 'warning',
	cards: ['downloads']
};
