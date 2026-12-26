import { t } from '#lib/i18n/t.js';
import * as v from 'valibot';
import { Http, OPEN_FIELD, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'node-exporter',
	address: 'http://192.0.2.10:9100/metrics',
	name: 'Node Exporter',
	group: 'Infrastructure',
	help: 'N’importe quelle machine Linux : CPU, RAM, disques, réseau et températures. Une carte Hyperviseur, Stockage et une ligne de Ressources, avec un historique tenu par Preemdesk.',
	fields: [
		{
			key: 'url',
			label: 'Adresse des métriques',
			kind: 'url',
			required: true
		},
		OPEN_FIELD
	],
	schema: v.object({ url: Http, href: v.optional(Http), severity: Severity }),
	docs: {
		'': 'Une machine Linux par Node Exporter (voir docs/sondes.md) : cartes Hyperviseur, Stockage et Ressources.',
		url: 'Adresse des métriques de Node Exporter, en /metrics.'
	},
	probe: (values) => ({ url: values.url }),
	accept: (body) =>
		body.includes('node_cpu_seconds_total')
			? null
			: { ok: false, message: t("ce n'est pas Node Exporter à cette adresse") },
	machine: 'machine Linux',
	page: false,
	cards: ['node', 'storage', 'traffic', 'energy']
};
