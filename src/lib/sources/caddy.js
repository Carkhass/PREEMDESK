import * as v from 'valibot';
import { Http } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'caddy',
	name: 'Caddy',
	group: 'Réseau',
	help: "Débits par service. Son point de métriques, jamais son API d'administration.",
	fields: [{ key: 'url', label: 'Adresse des métriques', kind: 'url', required: true }],
	// Point de métriques de Caddy, jamais son API d'administration.
	schema: v.object({ url: Http }),
	docs: {
		'': "Débits par service. Son point de métriques (option per_host), jamais son API d'administration.",
		url: 'Adresse des métriques de Caddy, en /metrics.'
	},
	probe: (values) => ({ url: values.url })
};
