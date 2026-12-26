import { t } from '#lib/i18n/t.js';
import * as v from 'valibot';
import { Http, INSECURE_FIELD, OPEN_FIELD, Secret, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'unraid',
	name: 'Unraid',
	group: 'Infrastructure',
	help: 'NAS et hyperviseur : array, disques, VM et conteneurs. Unraid 7.2 et plus ; une clé au rôle Viewer suffit (Settings › Management Access › API Keys).',
	fields: [
		{ key: 'url', label: 'Adresse', kind: 'url', required: true },
		{ key: 'key', label: "Clé d'API", kind: 'secret', required: true, env: 'UNRAID_KEY' },
		INSECURE_FIELD,
		OPEN_FIELD
	],
	// Unraid 7.2 et plus : son API GraphQL, avec une clé au rôle Viewer.
	schema: v.object({
		url: Http,
		key: Secret,
		insecure: v.optional(v.boolean(), false),
		href: v.optional(Http),
		severity: Severity
	}),
	docs: {
		'': 'NAS et hyperviseur Unraid (7.2 et plus) : array, disques, VM et conteneurs. key : une clé au rôle Viewer.'
	},
	severity: 'critical',
	// La requête GraphQL la plus légère : le nom de la machine.
	probe: (values) => ({
		url: `${values.url}/graphql`,
		method: 'POST',
		headers: { 'Content-Type': 'application/json', 'x-api-key': values.key },
		body: JSON.stringify({ query: '{ info { os { hostname } } }' }),
		insecure: values.insecure === true
	}),
	// GraphQL répond 200 même quand il refuse : le refus est dans `errors`.
	accept: (body) => {
		let answer;
		try {
			answer = JSON.parse(body);
		} catch {
			return { ok: false, message: t("ce n'est pas l'API d'Unraid à cette adresse") };
		}
		if (answer?.errors?.length) return { ok: false, message: t('clé refusée ou API indisponible') };
		if (!answer?.data?.info) {
			return { ok: false, message: t("ce n'est pas l'API d'Unraid à cette adresse") };
		}
		return null;
	},
	machine: 'Unraid',
	cards: ['node', 'guests', 'storage', 'traffic']
};
