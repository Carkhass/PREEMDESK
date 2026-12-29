import { t } from '#lib/i18n/t.js';
import * as v from 'valibot';

/**
 * Ce que les fiches des sources partagent : les formes de leur config et leurs champs habituels.
 *
 * @typedef {'url' | 'text' | 'secret' | 'bool' | 'list' | 'select'} FieldKind
 * @typedef {'critical' | 'warning' | 'info'} Severity
 * @typedef {{ key: string, label: string, kind: FieldKind, required?: boolean, env?: string, help?: string, placeholder?: string, choices?: [string, string][], when?: (form: Record<string, any>) => boolean }} SourceField
 * @typedef {{ url: string, method?: string, headers?: Record<string, string>, body?: string, insecure?: boolean, timeoutMs?: number }} ProbeRequest
 * @typedef {{
 *   id: string,
 *   name: string,
 *   group: string,
 *   help: string,
 *   fields: SourceField[],
 *   schema: v.ObjectSchema<any, any>,
 *   docs: Record<string, string>,
 *   severity?: Severity,
 *   probe?: (values: Record<string, any>) => ProbeRequest,
 *   accept?: (body: string, status?: number) => { ok: false, message: string } | null,
 *   refusal?: (status: number, body: string) => string | null,
 *   machine?: string,
 *   address?: string,
 *   cards?: string[],
 *   metrics?: string[],
 *   frame?: false,
 *   page?: false,
 *   site?: (values: Record<string, any>) => string | null
 * }} Source
 * Une fiche : `fields` pour la page de réglages, `schema` pour le YAML, `docs` pour l'éditeur (`''` : la
 * source elle-même), `severity` par défaut de ses alertes, `probe` la requête la plus légère qui prouve
 * qu'elle répond (`accept` lit les réponses 2xx qui sont des refus, `refusal` dit pourquoi une erreur, avant le message commun), `address` son adresse habituelle, port
 * par défaut compris (l'exemple du champ Adresse, et son port en aide dessous), `machine` si son hôte est une
 * machine où se connecter, `frame: false` si son interface refuse de s'ouvrir dans la page, `cards`
 * les cartes qu'elle alimente, `metrics` les mesures qu'elle offre aux tuiles de Services, `page: false`
 * si son adresse n'est pas une page à ouvrir (le titre d'une carte ne suit alors que `href`),
 * `site` la page que sa tuile de Services ouvre, quand son adresse n'est pas celle d'une API (`null` : rien à ouvrir).
 */

/** Les gravités, dans l'ordre : ce que le YAML écrit, et ce que le code compare. */
export const SEVERITIES = /** @type {const} */ (['critical', 'warning', 'info']);
/** Les mots français d'avant, acceptés pour toujours. */
const FRENCH = /** @type {Record<string, Severity>} */ ({
	critique: 'critical',
	alerte: 'warning'
});
/** Une gravité écrite dans le YAML, en anglais ou en français : toujours rendue en anglais. */
export const SeverityWord = v.pipe(
	v.picklist([...SEVERITIES, 'critique', 'alerte']),
	v.transform((word) => /** @type {Severity} */ (FRENCH[word] ?? word))
);
export const Severity = v.optional(SeverityWord);
// `v.url()` accepte « hote:8006 » (le schéma serait « hote: ») : on exige http ou https.
export const Http = v.pipe(
	v.string(),
	v.url(),
	v.regex(/^https?:\/\//i, () => t('attendu une adresse qui commence par http:// ou https://'))
);
export const Secret = v.pipe(v.string(), v.nonEmpty());
export const KeyedService = v.object({
	url: Http,
	key: Secret,
	href: v.optional(Http),
	severity: Severity
});
export const LoginService = v.object({
	url: Http,
	login: Secret,
	href: v.optional(Http),
	severity: Severity
});

/** @type {SourceField} */
export const OPEN_FIELD = {
	key: 'href',
	label: 'Adresse à ouvrir',
	kind: 'url',
	help: "Celle que suit le titre de la carte, si le navigateur n'atteint pas l'adresse ci-dessus."
};
/** @type {SourceField} */
export const INSECURE_FIELD = {
	key: 'insecure',
	label: 'Accepter un certificat auto-signé',
	kind: 'bool'
};
export const LOGIN_HELP = 'Au format utilisateur!motdepasse.';

/** @type {(env: string) => SourceField[]} */
export const urlAndKey = (env) => [
	{ key: 'url', label: 'Adresse', kind: 'url', required: true },
	{ key: 'key', label: "Clé d'API", kind: 'secret', required: true, env },
	OPEN_FIELD
];

/**
 * `utilisateur!motdepasse` en en-tête Basic. `btoa` : la fiche se lit aussi dans le navigateur.
 * @param {string} user
 * @param {string} password
 */
export const basicAuth = (user, password) =>
	`Basic ${btoa(String.fromCharCode(...new TextEncoder().encode(`${user}:${password}`)))}`;

/**
 * Traduit une chaîne `utilisateur!motdepasse` (ou `utilisateur:motdepasse`) en en-tête Basic.
 * @param {string} login
 */
export function basicAuthFrom(login) {
	const raw = String(login ?? '');
	const sep = raw.includes('!') ? raw.indexOf('!') : raw.indexOf(':');
	if (sep === -1) return basicAuth(raw, '');
	return basicAuth(raw.slice(0, sep), raw.slice(sep + 1));
}
