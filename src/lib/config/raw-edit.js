import { t } from '#lib/i18n/t.js';
import { LineCounter, parseDocument } from 'yaml';
import { interpolate } from './interpolate.js';
import { providerInstances } from './instances.js';
import { sourceById } from './sources.js';

/**
 * Gardes de l'éditeur YAML des réglages. Une session ouverte voit le fichier, pas `.env` : rien de ce
 * qu'elle écrit ne doit lui permettre de lire une clé. Mêmes règles que les fiches de l'onglet API :
 * aucune clé en clair dans le fichier, aucune référence `${…}` nouvelle ou déplacée, et une clé
 * enregistrée ne part pas vers une nouvelle adresse.
 *
 * @typedef {import('./parse.js').ConfigError} ConfigError
 */

const REFERENCE = /^\$\{[A-Za-z_][A-Za-z0-9_]*\}$/;
const HAS_REFERENCE = /\$\{/;

/** Taille au-delà de laquelle l'éditeur refuse un fichier : bien plus que n'importe quelle config. */
export const MAX_RAW_BYTES = 256 * 1024;

/** @param {string} text */
function read(text) {
	const lines = new LineCounter();
	const doc = parseDocument(text, { lineCounter: lines });
	/** @param {(string | number)[]} path */
	const lineOf = (path) => {
		for (let depth = path.length; depth > 0; depth -= 1) {
			const node = /** @type {any} */ (doc.getIn(path.slice(0, depth), true));
			if (node?.range) return lines.linePos(node.range[0]).line;
		}
		return null;
	};
	return { data: doc.errors.length ? null : (doc.toJS() ?? {}), lineOf };
}

/**
 * Chaque chaîne du document, avec son chemin.
 * @param {unknown} value
 * @param {(string | number)[]} [path]
 * @returns {Generator<{ path: (string | number)[], value: string }>}
 */
function* strings(value, path = []) {
	if (typeof value === 'string') yield { path, value };
	else if (Array.isArray(value)) {
		for (const [i, item] of value.entries()) yield* strings(item, [...path, i]);
	} else if (value && typeof value === 'object') {
		for (const [key, item] of Object.entries(value)) yield* strings(item, [...path, key]);
	}
}

/** @param {unknown} data @param {(string | number)[]} path */
const at = (data, path) =>
	path.reduce((node, key) => /** @type {any} */ (node)?.[key], /** @type {unknown} */ (data));

/** @param {unknown} value */
const isBlank = (value) => value === undefined || value === null || value === '';

/** @param {unknown} url */
function originOf(url) {
	try {
		return new URL(String(url)).origin;
	} catch {
		return '';
	}
}

/**
 * Les clés écrites en clair : tant qu'il en reste, le fichier ne part pas au navigateur.
 * @param {string} text
 * @returns {ConfigError[]}
 */
export function plainSecrets(text) {
	const { data, lineOf } = read(text);
	/** @type {ConfigError[]} */
	const found = [];
	// Toutes les sources, sous le nom d'un service ou sous un nom libre avec `kind`.
	for (const { name, kind, config: stored } of providerInstances(data?.providers)) {
		const source = sourceById(kind);
		if (!source) continue;
		for (const field of source.fields) {
			const value = stored[field.key];
			if (field.kind !== 'secret' || isBlank(value) || REFERENCE.test(String(value))) continue;
			const path = ['providers', name, field.key];
			found.push({
				key: path.join('.'),
				line: lineOf(path),
				message:
					name === kind
						? t("clé écrite en clair : la saisir dans l'onglet API ({name}), elle ira dans .env", { name: source.name })
						: t('clé écrite en clair : la mettre dans .env et la référencer ici en {reference}', {
					reference: '${NOM_VARIABLE}'
				})
			});
		}
	}
	return found;
}

/**
 * Une référence dans `notify` (l'adresse d'un webhook, un jeton de bot) : les notifications n'ont pas
 * d'onglet, elles s'écrivent ici. Mais leurs valeurs partent vers une adresse choisie dans ce même
 * fichier : la clé d'une source, ou un mot de passe de Preemdesk, y partiraient aussi. Permise donc si
 * elle occupe toute la valeur et nomme une variable qui ne sert qu'aux notifications.
 * @param {string} value
 * @param {unknown} next
 * @param {unknown} previous
 * @returns {string | null} `null` si elle est permise, sinon pourquoi.
 */
function notifyReference(value, next, previous) {
	if (!REFERENCE.test(value)) {
		return t('dans notify, une référence occupe toute la valeur : {example}', {
			example: 'url: "${DISCORD_WEBHOOK}"'
		});
	}
	const name = value.slice(2, -1);
	const elsewhere = (/** @type {any} */ data) =>
		[...strings({ ...data, notify: undefined })].some(({ value: other }) =>
			other.includes(`\${${name}}`)
		);
	if (name.startsWith('PREEMDESK_') || elsewhere(next) || elsewhere(previous)) {
		return t("dans notify, une variable qui ne sert qu'aux notifications : {name} sert déjà ailleurs", { name });
	}
	return null;
}

/**
 * Ce que la version proposée ferait sortir de `.env`, comparée au fichier actuel.
 * Une erreur nomme une clé et une ligne, jamais une valeur.
 * @param {string} before Le fichier sur le disque.
 * @param {string} after Le texte de l'éditeur.
 * @param {Record<string, string | undefined>} env
 * @returns {ConfigError[]}
 */
export function guardRawEdit(before, after, env) {
	const next = read(after);
	// Un YAML illisible ne révèle rien : la validation dira où il casse.
	if (!next.data) return [];
	const previous = read(before).data ?? {};
	const errors = plainSecrets(after);

	for (const { path, value } of strings(next.data)) {
		if (!HAS_REFERENCE.test(value) || at(previous, path) === value) continue;
		const notifyProblem = path[0] === 'notify' ? notifyReference(value, next.data, previous) : '';
		if (notifyProblem === null) continue;
		errors.push({
			key: path.join('.') || 'racine',
			line: next.lineOf(path),
			message:
				notifyProblem ||
				t("référence ${…} nouvelle ou déplacée : elle pourrait afficher une clé, à régler dans l'onglet API ou dans le fichier")
		});
	}

	for (const { name, kind, config: now } of providerInstances(next.data.providers)) {
		const source = sourceById(kind);
		if (!source?.fields.some((field) => field.key === 'url')) continue;
		const old = previous.providers?.[name];
		if (!old || typeof old !== 'object') continue;
		const keyed = source.fields.some(
			(field) => field.kind === 'secret' && !isBlank(old[field.key]) && !isBlank(now[field.key])
		);
		const from = originOf(interpolate(old.url, env));
		const to = originOf(interpolate(now.url, env));
		if (!keyed || !from || !to || from === to) continue;
		const path = ['providers', name, 'url'];
		errors.push({
			key: path.join('.'),
			line: next.lineOf(path),
			message:
				name === kind
					? t("nouvelle adresse : ressaisir la clé de {name} dans l'onglet API", { name: source.name })
					: t('nouvelle adresse : la clé de cette source se change dans .env, pas depuis cette page')
		});
	}
	return errors.sort((a, b) => (a.line ?? Infinity) - (b.line ?? Infinity));
}
