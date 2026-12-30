import { KeyedService, OPEN_FIELD } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'homeassistant',
	address: 'http://192.0.2.10:8123',
	name: 'Home Assistant',
	group: 'Maison',
	help: 'La maison en un coup d’œil : lumières allumées, ouvertures, mouvements, présences, et les entités que la carte Maison nomme.',
	fields: [
		{ key: 'url', label: 'Adresse', kind: 'url', required: true },
		{
			key: 'key',
			label: 'Jeton longue durée',
			kind: 'secret',
			required: true,
			env: 'HOMEASSISTANT_TOKEN',
			help: 'Créé dans Home Assistant, Profil › Sécurité › Jetons d’accès longue durée. Un jeton ne se limite pas à la lecture : crée-le sur un utilisateur dédié, non administrateur.'
		},
		OPEN_FIELD
	],
	schema: KeyedService,
	severity: 'critical',
	docs: {
		'': 'Home Assistant : la carte MAISON lit /api/states (l’état de toutes les entités, en lecture seule) toutes les 30 s. key : un jeton longue durée, d’un utilisateur dédié non administrateur (un jeton ne se limite pas à la lecture). Sans options.entities, la carte montre un résumé ; avec, ces entités.'
	},
	probe: (values) => ({
		url: `${values.url}/api/`,
		headers: { Authorization: `Bearer ${values.key}` }
	}),
	cards: ['home', 'energy']
};
