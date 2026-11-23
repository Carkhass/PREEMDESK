import * as v from 'valibot';
import { Http, OPEN_FIELD, LOGIN_HELP, Secret, Severity } from './common.js';
import { DONE_DOCS, DONE_ENTRIES, HIDE_FIELD } from './qbittorrent.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'transmission',
	address: 'http://192.0.2.10:9091',
	name: 'Transmission',
	group: 'Médias',
	help: 'Torrents en cours, bloqués et terminés, dans la carte Téléchargements.',
	fields: [
		HIDE_FIELD,
		{ key: 'url', label: 'Adresse', kind: 'url', required: true },
		{
			key: 'login',
			label: 'Identifiants',
			kind: 'secret',
			env: 'TRANSMISSION_LOGIN',
			help: `Seulement si Transmission demande un mot de passe. ${LOGIN_HELP}`
		},
		OPEN_FIELD
	],
	schema: v.object({
		url: Http,
		login: v.optional(Secret),
		href: v.optional(Http),
		severity: Severity,
		...DONE_ENTRIES
	}),
	docs: {
		'': 'Transmission (port 9091) : torrents en cours, bloqués et terminés dans la carte Téléchargements, et l’alerte des téléchargements bloqués.',
		login:
			'utilisateur!motdepasse, seulement si Transmission en demande un (rpc-authentication-required).',
		...DONE_DOCS
	},
	severity: 'warning',
	cards: ['downloads']
};
