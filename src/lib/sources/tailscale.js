import * as v from 'valibot';
import { Http, Secret, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'tailscale',
	name: 'Tailscale',
	group: 'Réseau',
	help: "Les appareils du réseau Tailscale, en ligne ou non, et leurs clés qui expirent. Une clé d'API (tskey-api-…), par son API en ligne.",
	fields: [
		{ key: 'key', label: "Clé d'API", kind: 'secret', required: true, env: 'TAILSCALE_KEY' },
		{
			key: 'tailnet',
			label: 'Réseau',
			kind: 'text',
			help: 'Son nom, seulement si la clé en voit plusieurs ; celui de la clé par défaut.'
		}
	],
	schema: v.object({
		key: Secret,
		tailnet: v.optional(v.string()),
		href: v.optional(Http),
		severity: Severity
	}),
	docs: {
		'': "Tailscale, par son API en ligne (api.tailscale.com) : les appareils du réseau, en ligne ou non, vus quand, et une alerte quand la clé de l'un expire dans moins de 7 jours. Clé d'API créée dans la console (Settings › Keys), valable 90 jours au plus.",
		tailnet: 'Le nom du réseau, seulement si la clé en voit plusieurs. Absent : celui de la clé.'
	},
	probe: (values) => ({
		url: `https://api.tailscale.com/api/v2/tailnet/${encodeURIComponent(values.tailnet || '-')}/devices`,
		headers: { Authorization: `Bearer ${values.key}` }
	}),
	page: false,
	cards: ['remote'],
	metrics: ['tailscale.online']
};
