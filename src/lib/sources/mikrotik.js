import * as v from 'valibot';
import {
	basicAuthFrom,
	Http,
	INSECURE_FIELD,
	LOGIN_HELP,
	OPEN_FIELD,
	Secret,
	Severity
} from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'mikrotik',
	address: 'https://192.168.88.1',
	name: 'MikroTik (RouterOS)',
	group: 'Réseau',
	help: 'Routeur MikroTik RouterOS 7+ via son API REST (`/rest/`) : état WAN, débits Rx/Tx, baux DHCP et WireGuard.',
	fields: [
		{ key: 'url', label: 'Adresse', kind: 'url', required: true },
		{
			key: 'login',
			label: 'Identifiants',
			kind: 'secret',
			required: true,
			env: 'MIKROTIK_LOGIN',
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
		'': 'MikroTik RouterOS 7 (/rest/system/resource) : interfaces, débits, baux DHCP et santé dans Box et Scène LAN.',
		login: 'Identifiants RouterOS en lecture au format utilisateur!motdepasse.'
	},
	severity: 'critical',
	probe: (values) => {
		const auth = basicAuthFrom(String(values.login ?? ''));
		/** @type {Record<string, string>} */
		const headers = auth ? { Authorization: auth } : {};
		return {
			url: `${String(values.url).replace(/\/+$/, '')}/rest/system/resource`,
			headers,
			insecure: values.insecure === true
		};
	},
	machine: 'MikroTik',
	cards: ['router', 'speed', 'lan']
};
