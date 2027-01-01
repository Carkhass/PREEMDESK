import * as v from 'valibot';
import { Http, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'caddy',
	name: 'Caddy',
	group: 'Réseau',
	help: "Débits par service. Son point de métriques, jamais son API d'administration.",
	fields: [
		{ key: 'url', label: 'Adresse des métriques', kind: 'url', required: true },
		{
			key: 'caddyfile',
			label: 'Chemin du Caddyfile (optionnel)',
			kind: 'text',
			placeholder: '/data/Caddyfile'
		}
	],
	// Point de métriques de Caddy, jamais son API d'administration. `caddyfile` est lu en lecture seule.
	schema: v.object({
		url: Http,
		caddyfile: v.optional(v.pipe(v.string(), v.nonEmpty())),
		severity: Severity
	}),
	docs: {
		'': "Débits par service. Son point de métriques (option per_host), jamais son API d'administration.",
		url: 'Adresse des métriques de Caddy, en /metrics.',
		caddyfile:
			'Chemin d’un Caddyfile monté en lecture seule (relatif au dossier de la config) pour relier chaque hôte à son amont dans la chaîne d’impact.'
	},
	severity: 'critical',
	probe: (values) => ({ url: values.url })
};
