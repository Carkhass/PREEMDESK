import { MESSAGES } from './messages.js';

/**
 * @typedef {string | { one: string, other: string } | ((params: Record<string, any>) => string)} Message
 *   Un texte, ses deux formes selon `n` (règles de pluriel de la langue), ou une fonction pour le reste
 *   (élision : « d'Uptime Kuma », « de Gatus »).
 */

/**
 * Une instance, une langue : celle de `locale` dans le YAML, relue à chaque rechargement côté serveur, posée par la
 * mise en page côté navigateur.
 */
const store = /** @type {{ __preemdeskLanguage?: string, __preemdeskLocale?: string }} */ (
	globalThis
);

/**
 * La langue des textes, d'après `locale` (fr-FR, en-GB…). Une langue sans catalogue retombe sur le français.
 * @param {string | undefined} locale
 */
export function setLocale(locale) {
	let tag = 'fr-FR';
	try {
		tag = Intl.getCanonicalLocales(String(locale ?? ''))[0] ?? tag;
	} catch {
		// Une étiquette illisible : le français.
	}
	const language = tag.slice(0, 2).toLowerCase();
	const known = language in MESSAGES;
	store.__preemdeskLanguage = known ? language : 'fr';
	store.__preemdeskLocale = known ? tag : 'fr-FR';
}

export const language = () => store.__preemdeskLanguage ?? 'fr';
/** La locale entière, pour les dates et les nombres (`toLocaleString`). */
export const locale = () => store.__preemdeskLocale ?? 'fr-FR';

/** Les règles de pluriel de chaque langue : les construire coûte bien plus que les lire. @type {Record<string, Intl.PluralRules>} */
const plurals = {};

/**
 * Le texte d'une clé dans la langue courante, ses `{valeurs}` remplacées. Une clé absente de la
 * langue prend le français ; absente partout, elle s'affiche telle quelle. L'interface écrit son texte
 * français comme clé (`t('Gérer les desks')`), et ses deux formes pour un pluriel
 * (`t({ one: '{n} résultat', other: '{n} résultats' }, { n })`, cherché sous sa forme `other`).
 * @param {string | { one: string, other: string }} key
 * @param {Record<string, any>} [params]
 */
export function t(key, params = {}) {
	const lang = language();
	const name = typeof key === 'string' ? key : key.other;
	/** @type {Message} */
	const entry = MESSAGES[lang]?.[name] ?? MESSAGES.fr[name] ?? key;
	if (typeof entry === 'function') return entry(params);
	const text =
		typeof entry === 'string'
			? entry
			: (plurals[lang] ??= new Intl.PluralRules(lang)).select(Number(params.n)) === 'one'
				? entry.one
				: entry.other;
	return text.replace(/\{(\w+)\}/g, (_, name) => String(params[name] ?? ''));
}
