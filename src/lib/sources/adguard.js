import { splitLogin } from '#lib/providers/json.js';
import { LOGIN_HELP, LoginService, OPEN_FIELD, basicAuth } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'adguard',
	name: 'AdGuard',
	group: 'Réseau',
	help: 'Requêtes DNS et blocages.',
	fields: [
		{ key: 'url', label: 'Adresse', kind: 'url', required: true },
		{
			key: 'login',
			label: 'Identifiants',
			kind: 'secret',
			required: true,
			env: 'ADGUARD_LOGIN',
			help: LOGIN_HELP
		},
		OPEN_FIELD
	],
	schema: LoginService,
	docs: { '': 'Requêtes DNS et blocages.' },
	severity: 'critical',
	probe: (values) => {
		const { user, password } = splitLogin(values.login);
		return {
			url: `${values.url}/control/status`,
			headers: { Authorization: basicAuth(user, password) }
		};
	},
	cards: ['network'],
	metrics: ['adguard.queries', 'adguard.blocked']
};
