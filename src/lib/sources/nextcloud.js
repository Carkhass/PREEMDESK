import * as v from 'valibot';
import { basicAuth, Http, LOGIN_HELP, OPEN_FIELD, Secret, Severity } from './common.js';
import { splitLogin } from '#lib/providers/json.js';

/**
 * L'en-tête de Nextcloud : le jeton de serverinfo (NC-Token), sinon un compte administrateur et un mot de
 * passe d'application.
 * @param {{ key?: unknown, login?: unknown }} values
 * @returns {Record<string, string>}
 */
export const nextcloudHeaders = (values) => {
	if (values.key) return { 'NC-Token': String(values.key), 'OCS-APIRequest': 'true' };
	const { user, password } = splitLogin(String(values.login ?? ''));
	return { Authorization: basicAuth(user, password), 'OCS-APIRequest': 'true' };
};

/** @type {import('./common.js').Source} */
export default {
	id: 'nextcloud',
	name: 'Nextcloud',
	group: 'Médias',
	help: "Fichiers, utilisateurs actifs et place libre, dans les compteurs. Le jeton de l'application serverinfo (occ config:app:set serverinfo token --value …), ou un compte administrateur.",
	fields: [
		{ key: 'url', label: 'Adresse', kind: 'url', required: true },
		{
			key: 'key',
			label: 'Jeton serverinfo',
			kind: 'secret',
			env: 'NEXTCLOUD_TOKEN',
			help: 'Créé par occ config:app:set serverinfo token --value <jeton>. Le plus sûr : il ne lit que les statistiques.'
		},
		{
			key: 'login',
			label: 'Ou identifiants',
			kind: 'secret',
			env: 'NEXTCLOUD_LOGIN',
			help: `Sans jeton : un administrateur et un mot de passe d'application. ${LOGIN_HELP}`
		},
		OPEN_FIELD
	],
	// L'un ou l'autre : sans les deux, Nextcloud répond 401, que le test et la carte disent.
	schema: v.object({
		url: Http,
		key: v.optional(Secret),
		login: v.optional(Secret),
		href: v.optional(Http),
		severity: Severity
	}),
	docs: {
		'': "Nextcloud : fichiers, utilisateurs actifs aujourd'hui et place libre, dans la carte Compteurs, par l'application serverinfo.",
		key: 'Le jeton de serverinfo (NC-Token), posé par occ config:app:set serverinfo token --value <jeton> : il ne lit que les statistiques.',
		login:
			"Sans jeton : utilisateur!motdepasse d'un administrateur, avec un mot de passe d'application."
	},
	probe: (values) => ({
		url: `${values.url}/ocs/v2.php/apps/serverinfo/api/v1/info?format=json`,
		headers: nextcloudHeaders(values)
	}),
	cards: ['counters'],
	metrics: ['nextcloud.files', 'nextcloud.active', 'nextcloud.users']
};
