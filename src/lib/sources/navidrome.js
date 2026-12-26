import { t } from '#lib/i18n/t.js';
import * as v from 'valibot';
import { Http, INSECURE_FIELD, LOGIN_HELP, OPEN_FIELD, Secret, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'navidrome',
	address: 'http://192.0.2.10:4533',
	name: 'Navidrome',
	group: 'Médias',
	help: "La musique en cours d'écoute, dans la carte de lecture en cours, à côté des films et des séries. Un compte Navidrome, même sans droits d'administration.",
	fields: [
		{ key: 'url', label: 'Adresse', kind: 'url', required: true },
		{
			key: 'login',
			label: 'Identifiants',
			kind: 'secret',
			required: true,
			env: 'NAVIDROME_LOGIN',
			help: LOGIN_HELP
		},
		INSECURE_FIELD,
		OPEN_FIELD
	],
	schema: v.object({
		url: Http,
		login: Secret,
		insecure: v.optional(v.boolean(), false),
		href: v.optional(Http),
		severity: Severity
	}),
	docs: {
		'': "Navidrome (port 4533) : la musique en cours d'écoute, par l'API Subsonic (getNowPlaying), dans la carte de lecture en cours. login : utilisateur!motdepasse ; le mot de passe part en jeton salé, jamais en clair."
	},
	// Le test passe par `ping`, avec le mot de passe en hexadécimal (`enc:`), que Subsonic accepte aussi : le
	// jeton salé demande md5, absent du navigateur où la fiche se lit aussi.
	probe: (values) => {
		const at = String(values.login).indexOf('!');
		const user = at === -1 ? values.login : values.login.slice(0, at);
		const password = at === -1 ? '' : values.login.slice(at + 1);
		const hex = [...new TextEncoder().encode(password)]
			.map((byte) => byte.toString(16).padStart(2, '0'))
			.join('');
		const query = new URLSearchParams({
			u: user,
			p: `enc:${hex}`,
			v: '1.16.1',
			c: 'preemdesk',
			f: 'json'
		});
		return { url: `${values.url}/rest/ping.view?${query}`, insecure: values.insecure === true };
	},
	// Subsonic répond 200 même à de mauvais identifiants : c'est son statut qui le dit.
	accept: (body) =>
		/"status"\s*:\s*"ok"/.test(body)
			? null
			: { ok: false, message: t('Navidrome refuse ces identifiants.') },
	cards: ['plex-now']
};
