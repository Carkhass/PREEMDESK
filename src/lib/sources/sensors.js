import * as v from 'valibot';
import { Http } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'sensors',
	address: 'http://192.0.2.10:9100/metrics',
	name: 'Sondes',
	group: 'Infrastructure',
	help: 'Températures, par Node Exporter.',
	fields: [{ key: 'url', label: 'Adresse des métriques', kind: 'url', required: true }],
	schema: v.object({ url: Http }),
	docs: {
		'': 'Températures du CPU et des disques, par Node Exporter (voir docs/sondes.md).',
		url: 'Adresse des métriques de Node Exporter, en /metrics.'
	},
	probe: (values) => ({ url: values.url })
};
