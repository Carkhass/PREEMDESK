import { t } from '#lib/i18n/t.js';
import * as v from 'valibot';
import { splitLogin } from '#lib/providers/json.js';
import { LOGIN_HELP, LoginService, OPEN_FIELD } from './common.js';

/** Combien de derniers terminés la carte Téléchargements montre, au plus. */
export const MAX_DONE_COUNT = 20;

/** Les réglages des derniers terminés, communs à tous les clients de la carte Téléchargements. */
export const DONE_ENTRIES = {
	// Catégories écartées de la liste des terminés (les doublons de cross-seed, par exemple).
	hideCategories: v.optional(v.array(v.string())),
	// Combien de derniers terminés montre la carte.
	doneCount: v.optional(
		v.pipe(
			v.number(),
			v.integer(),
			v.minValue(1),
			v.maxValue(MAX_DONE_COUNT, `au plus ${MAX_DONE_COUNT}`)
		)
	)
};
/** @type {import('./common.js').SourceField} */
export const HIDE_FIELD = {
	key: 'hideCategories',
	label: 'Catégories masquées des terminés',
	kind: 'list',
	help: 'Se règle aussi depuis la carte Téléchargements.'
};
export const DONE_DOCS = {
	hideCategories:
		'Catégories écartées de la liste des terminés de la carte Téléchargements, par exemple celle de cross-seed. Réglable depuis la carte. Absente : toutes.',
	doneCount:
		'Combien de derniers terminés montre la carte Téléchargements, de 1 à 20. Réglable depuis la carte. 5 par défaut.'
};

/** @type {import('./common.js').Source} */
export default {
	id: 'qbittorrent',
	address: 'http://192.0.2.10:8080',
	name: 'qBittorrent',
	group: 'Médias',
	help: 'Torrents, et ceux qui sont bloqués.',
	fields: [
		HIDE_FIELD,
		{ key: 'url', label: 'Adresse', kind: 'url', required: true },
		{
			key: 'login',
			label: 'Identifiants',
			kind: 'secret',
			required: true,
			env: 'QBITTORRENT_LOGIN',
			help: LOGIN_HELP
		},
		OPEN_FIELD
	],
	schema: v.object({
		...LoginService.entries,
		...DONE_ENTRIES
	}),
	docs: {
		'': 'Torrents, et ceux qui sont bloqués.',
		...DONE_DOCS
	},
	severity: 'warning',
	probe: (values) => {
		const { user, password } = splitLogin(values.login);
		return {
			url: `${values.url}/api/v2/auth/login`,
			method: 'POST',
			headers: { 'Content-Type': 'application/x-www-form-urlencoded', Referer: values.url },
			body: new URLSearchParams({ username: user, password }).toString()
		};
	},
	// Avant la 5.2, 200 « Ok. » ou 200 « Fails. » ; depuis, 204 sans corps, et 401 pour un mauvais mot de passe.
	accept: (body, status) =>
		status === 204 || body.trim().startsWith('Ok')
			? null
			: { ok: false, message: t('identifiants refusés') },
	// Son interface refuse de s'afficher dans le cadre d'une autre page.
	frame: false,
	cards: ['downloads'],
	metrics: ['qbittorrent.torrents']
};
