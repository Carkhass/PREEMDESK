import * as v from 'valibot';
import { basicAuth, Http, LOGIN_HELP, OPEN_FIELD, Secret, Severity } from './common.js';
import { splitLogin } from '#lib/providers/json.js';

/** @param {unknown} login @returns {Record<string, string>} */
export const wudHeaders = (login) => {
	if (!login) return {};
	const { user, password } = splitLogin(String(login));
	return { Authorization: basicAuth(user, password) };
};

/** @type {import('./common.js').Source} */
export default {
	id: 'wud',
	address: 'http://192.0.2.10:3000',
	name: "What's Up Docker",
	group: 'Infrastructure',
	help: 'Les images Docker en retard et leurs versions, dans la carte Mises à jour.',
	fields: [
		{ key: 'url', label: 'Adresse', kind: 'url', required: true },
		{
			key: 'login',
			label: 'Identifiants',
			kind: 'secret',
			env: 'WUD_LOGIN',
			help: `Seulement si What's Up Docker en demande (WUD_AUTH_BASIC). ${LOGIN_HELP}`
		},
		OPEN_FIELD
	],
	schema: v.object({
		url: Http,
		login: v.optional(Secret),
		href: v.optional(Http),
		severity: Severity
	}),
	docs: {
		'': "What's Up Docker (port 3000) : les conteneurs dont l'image a une version plus récente, avec l'écart (majeure, mineure, correctif, image refaite), dans la carte Mises à jour.",
		login: "utilisateur!motdepasse, seulement si What's Up Docker en demande."
	},
	severity: 'info',
	probe: (values) => ({ url: `${values.url}/api/containers`, headers: wudHeaders(values.login) }),
	cards: ['updates']
};
