import { t } from '#lib/i18n/t.js';
import * as v from 'valibot';
import { Http, INSECURE_FIELD, OPEN_FIELD, Secret, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'api',
	name: 'API (carte générée)',
	group: 'Outils',
	help: 'N’importe quelle API qui répond en JSON, pour un service sans intégration dédiée : la carte API affiche les champs sélectionnés, en chiffres ou en liste. Une source par adresse.',
	fields: [
		{ key: 'url', label: 'Adresse de la réponse JSON', kind: 'url', required: true },
		{
			key: 'header',
			label: "En-tête d'authentification",
			kind: 'text',
			placeholder: 'Authorization',
			help: 'Son nom, si le service en demande un : Authorization par défaut, X-Api-Key, X-Auth-Token…'
		},
		{
			key: 'key',
			label: 'Valeur de l’en-tête',
			kind: 'secret',
			env: 'API_KEY',
			help: 'Telle que le service l’attend : « Bearer abc… », « token abc… », ou la clé seule.'
		},
		INSECURE_FIELD,
		OPEN_FIELD
	],
	schema: v.object({
		url: Http,
		header: v.optional(
			v.pipe(
				v.string(),
				v.regex(/^[A-Za-z0-9-]{1,64}$/, () => t('un nom d’en-tête HTTP'))
			)
		),
		key: v.optional(Secret),
		insecure: v.optional(v.boolean(), false),
		href: v.optional(Http),
		severity: Severity
	}),
	docs: {
		'': 'Une API JSON quelconque, lue par le serveur : une carte API en montre les champs choisis (sa roue crantée, CHAMPS, derrière le mot de passe admin). Plusieurs sources de ce genre, chacune sous son nom : gitea: { kind: api, url: … }.',
		header:
			"Le nom de l'en-tête d'authentification : Authorization par défaut, ou X-Api-Key, X-Auth-Token…",
		key: "La valeur de l'en-tête, en référence ${…} vers .env : « Bearer abc… », « token abc… » ou la clé seule."
	},
	probe: (values) => ({
		url: String(values.url),
		headers: values.key ? { [String(values.header || 'Authorization')]: String(values.key) } : {},
		insecure: values.insecure === true
	}),
	// Une réponse 200 qui n'est pas du JSON : la carte n'aurait rien à montrer.
	accept: (body) => {
		try {
			JSON.parse(body);
			return null;
		} catch {
			return { ok: false, message: t('la réponse n’est pas du JSON') };
		}
	},
	cards: ['api']
};
