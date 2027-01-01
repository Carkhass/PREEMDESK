import { KeyedService, OPEN_FIELD } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'pihole',
	name: 'Pi-hole',
	group: 'Réseau',
	help: "Requêtes DNS et blocages, additionnés à ceux d'AdGuard dans la carte Réseau. Pi-hole 6 : un mot de passe d'application, dans Réglages › API.",
	fields: [
		{ key: 'url', label: 'Adresse', kind: 'url', required: true },
		{
			key: 'key',
			label: "Mot de passe d'application",
			kind: 'secret',
			required: true,
			env: 'PIHOLE_KEY'
		},
		OPEN_FIELD
	],
	// `key` : le mot de passe d'application de Pi-hole.
	schema: KeyedService,
	docs: {
		'': "Requêtes DNS et blocages de Pi-hole 6, additionnés à ceux d'AdGuard. key : un mot de passe d'application (Réglages › API)."
	},
	severity: 'critical',
	// La connexion elle-même : Pi-hole répond 401 à un mauvais mot de passe d'application. La session
	// ouverte est refermée aussitôt (pihole.server.js).
	probe: (values) => ({
		url: `${values.url}/api/auth`,
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ password: values.key })
	}),
	cards: ['network'],
	metrics: ['pihole.queries', 'pihole.blocked']
};
