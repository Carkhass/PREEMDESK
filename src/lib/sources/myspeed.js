import * as v from 'valibot';
import { Http, OPEN_FIELD, Secret, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'myspeed',
	address: 'http://192.0.2.10:5216',
	name: 'MySpeed',
	group: 'Réseau',
	help: 'Débit Internet, testé à intervalle régulier par MySpeed : la carte Débit montre ses derniers tests.',
	fields: [
		{ key: 'url', label: 'Adresse', kind: 'url', required: true },
		{
			key: 'password',
			label: 'Mot de passe',
			kind: 'secret',
			env: 'MYSPEED_PASSWORD',
			help: 'Seulement si MySpeed en demande un pour consulter les résultats.'
		},
		OPEN_FIELD
	],
	schema: v.object({
		url: Http,
		password: v.optional(Secret),
		href: v.optional(Http),
		severity: Severity
	}),
	docs: {
		'': 'MySpeed : la carte DÉBIT lit ses 30 derniers tests réussis (/api/speedtests), toutes les 5 minutes au plus. Sans speedtest: dans le YAML, c’est lui qui donne le débit.',
		password:
			'Le mot de passe de MySpeed, seulement s’il en demande un pour consulter les résultats ; dans .env : "${MYSPEED_PASSWORD}".'
	},
	probe: (values) => ({
		url: `${values.url}/api/speedtests?limit=1`,
		/** @type {Record<string, string>} */
		headers: values.password ? { password: values.password } : {}
	}),
	cards: ['speed']
};
