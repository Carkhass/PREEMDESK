import * as v from 'valibot';
import { Http, OPEN_FIELD, Secret, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'shelly',
	address: 'http://192.0.2.20',
	name: 'Shelly',
	group: 'Maison',
	help: 'Prises et compteurs Shelly (Gen1 / Gen2 / Gen3) sur le réseau local : puissance instantanée en watts, tension et énergie cumulée pour la carte Énergie.',
	fields: [
		{
			key: 'url',
			label: 'Adresse',
			kind: 'url',
			required: true,
			placeholder: 'http://192.168.1.50'
		},
		{
			key: 'key',
			label: 'Mot de passe (optionnel)',
			kind: 'secret',
			env: 'SHELLY_PASSWORD',
			help: 'Requis uniquement si l’interface locale du Shelly est verrouillée par mot de passe (Gen1 Basic auth).'
		},
		OPEN_FIELD
	],
	schema: v.object({
		url: Http,
		key: v.optional(Secret),
		href: v.optional(Http),
		severity: Severity
	}),
	docs: {
		'': 'Prise ou module de mesure Shelly (Gen1 /status, Gen2/Gen3 /rpc/Shelly.GetStatus) pour la carte Énergie.',
		url: 'Adresse locale du module Shelly (http://IP).',
		key: 'Mot de passe éventuel en Gen1 (Basic auth, utilisateur admin).'
	},
	cards: ['energy']
};
