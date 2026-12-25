import * as v from 'valibot';
import {
	basicAuth,
	Http,
	INSECURE_FIELD,
	LOGIN_HELP,
	OPEN_FIELD,
	Secret,
	Severity
} from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'pikvm',
	address: 'https://192.0.2.30',
	name: 'PiKVM',
	group: 'Infrastructure',
	help: 'KVM sur IP PiKVM : état d’alimentation ATX, signal HDMI, image ISO montée, aperçu vidéo et accès direct à la console.',
	fields: [
		{ key: 'url', label: 'Adresse PiKVM', kind: 'url', required: true },
		{
			key: 'login',
			label: 'Identifiants',
			kind: 'secret',
			required: true,
			env: 'PIKVM_LOGIN',
			help: `${LOGIN_HELP} Compte web de PiKVM (ex. admin!admin).`
		},
		{ ...INSECURE_FIELD, help: 'PiKVM utilise par défaut un certificat HTTPS auto-signé.' },
		OPEN_FIELD
	],
	schema: v.object({
		url: Http,
		login: Secret,
		insecure: v.optional(v.boolean()),
		href: v.optional(Http),
		severity: Severity
	}),
	docs: {
		'': 'KVM sur IP PiKVM (/api/info, /api/atx, /api/streamer, /api/msd) pour la carte KVM // IP.',
		login: `Identifiants Basic Auth PiKVM (${LOGIN_HELP}).`,
		insecure: 'Accepter le certificat HTTPS auto-signé du PiKVM.'
	},
	probe: ({ url, login, insecure }) => {
		const [user = 'admin', pass = ''] = String(login ?? '').split('!');
		return {
			url: `${url.replace(/\/+$/, '')}/api/info`,
			headers: { Authorization: basicAuth(user, pass) },
			insecure: Boolean(insecure)
		};
	},
	severity: 'warning',
	cards: ['kvm']
};
