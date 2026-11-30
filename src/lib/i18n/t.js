import { MESSAGES } from './messages.js';

/**
 * @typedef {string | { one: string, other: string } | ((params: Record<string, any>) => string)} Message
 *   Un texte, ses deux formes selon `n` (règles de pluriel de la langue), ou une fonction pour le reste
 *   (élision : « d'Uptime Kuma », « de Gatus »).
 */

/** Une instance, une langue : celle de `locale` dans le YAML, relue à chaque rechargement. */
const store = /** @type {{ __preemdeskLanguage?: string }} */ (globalThis);

/**
 * La langue des textes du serveur (alertes, journal, notifications), d'après `locale` (fr-FR, en-GB…).
 * Une langue sans catalogue retombe sur le français.
 * @param {string | undefined} locale
 */
export function setLocale(locale) {
	const language = String(locale ?? '')
		.slice(0, 2)
		.toLowerCase();
	store.__preemdeskLanguage = language in MESSAGES ? language : 'fr';
}

export const language = () => store.__preemdeskLanguage ?? 'fr';

/**
 * Le texte d'une clé dans la langue courante, ses `{valeurs}` remplacées. Une clé absente de la
 * langue prend le français ; absente partout, elle s'affiche telle quelle.
 * @param {string} key
 * @param {Record<string, any>} [params]
 */
export function t(key, params = {}) {
	const lang = language();
	/** @type {Message | undefined} */
	const entry = MESSAGES[lang]?.[key] ?? MESSAGES.fr[key];
	if (entry === undefined) return key;
	if (typeof entry === 'function') return entry(params);
	const text =
		typeof entry === 'string'
			? entry
			: new Intl.PluralRules(lang).select(Number(params.n)) === 'one'
				? entry.one
				: entry.other;
	return text.replace(/\{(\w+)\}/g, (_, name) => String(params[name] ?? ''));
}
