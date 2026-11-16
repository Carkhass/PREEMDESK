import * as v from 'valibot';
import { Http, Secret, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'cloudflare',
	name: 'Cloudflare',
	group: 'Réseau',
	help: 'État du tunnel et de ses routes. Un jeton en lecture seule suffit.',
	fields: [
		{
			key: 'account',
			label: 'Identifiant du compte',
			kind: 'secret',
			required: true,
			env: 'CLOUDFLARE_ACCOUNTID'
		},
		{
			key: 'tunnel',
			label: 'Identifiant du tunnel',
			kind: 'secret',
			required: true,
			env: 'CLOUDFLARE_TUNNELID'
		},
		{ key: 'key', label: 'Jeton', kind: 'secret', required: true, env: 'CLOUDFLARE_KEY' }
	],
	schema: v.object({
		account: Secret,
		tunnel: Secret,
		key: Secret,
		href: v.optional(Http),
		severity: Severity
	}),
	docs: {
		'': 'État du tunnel et de ses routes. Un jeton en lecture seule suffit.',
		account: 'Identifiant du compte Cloudflare, en référence vers .env.',
		tunnel: 'Identifiant du tunnel, en référence vers .env.'
	},
	severity: 'critique',
	probe: (values) => ({
		url: `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(values.account)}/cfd_tunnel/${encodeURIComponent(values.tunnel)}`,
		headers: { Authorization: `Bearer ${values.key}` }
	}),
	cards: ['network'],
	metrics: ['cloudflare.routes']
};
