import * as v from 'valibot';
import { Http, OPEN_FIELD, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'frigate',
	name: 'Frigate',
	group: 'Maison',
	help: 'Caméras et détections.',
	fields: [{ key: 'url', label: 'Adresse', kind: 'url', required: true }, OPEN_FIELD],
	schema: v.object({ url: Http, href: v.optional(Http), severity: Severity }),
	docs: { '': 'Caméras et détections. Les images passent par Preemdesk, jamais en direct.' },
	severity: 'warning',
	probe: (values) => ({ url: `${values.url}/api/version` }),
	cards: ['cameras'],
	metrics: ['frigate.cameras']
};
