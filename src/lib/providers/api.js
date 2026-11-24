/**
 * La carte générée : une API JSON quelconque, déclarée sous `providers:` avec `kind: api`, dont une carte `api`
 * montre les champs qu'on lui choisit (`options.fields`), en chiffres ou en liste (`options.view`, `options.list`).
 *
 * Un chemin désigne un champ : des clés séparées par des points, un rang pour un tableau (`data.items.0.name`).
 * Le navigateur ne reçoit que les champs choisis par les cartes ; la réponse entière ne part qu'à l'arbre du choix,
 * derrière le mot de passe admin (`/api/settings/api-fields`).
 */
import { formatBytes, formatUptime, NO_VALUE } from '#lib/format.js';

/** Ce que l'arbre montre au plus : de quoi choisir, pas de quoi tout recopier. */
const TREE_MAX = 400;
const TREE_DEPTH = 8;
const SAMPLE_MAX = 80;
/** Les lignes d'une liste, au plus. */
export const LIST_MAX = 50;
/** Un chemin : des clés sans point ni espace, séparées par des points. */
export const API_PATH = /^[^.\s]{1,64}(\.[^.\s]{1,64}){0,11}$/;
export const API_FORMATS = /** @type {const} */ ([
	'auto',
	'number',
	'bytes',
	'percent',
	'duration',
	'date',
	'text'
]);
export const API_VIEWS = /** @type {const} */ (['numbers', 'list']);

/**
 * La valeur au bout d'un chemin, ou `undefined`.
 * @param {unknown} data
 * @param {string} path
 */
export function valueAt(data, path) {
	if (!path) return data;
	let at = /** @type {any} */ (data);
	for (const key of path.split('.')) {
		if (at === null || typeof at !== 'object') return undefined;
		// Une clé, pas une propriété héritée : `__proto__` ou `constructor` ne mènent nulle part.
		if (!Object.prototype.hasOwnProperty.call(at, key)) return undefined;
		at = at[key];
	}
	return at;
}

/** Une valeur simple, prête à partir : un texte trop long est coupé, un objet n'en est pas une. @param {unknown} value */
const plain = (value) =>
	typeof value === 'string'
		? value.slice(0, 500)
		: typeof value === 'number' || typeof value === 'boolean' || value === null
			? value
			: undefined;

/**
 * L'arbre d'une réponse, pour le choix des champs : chaque chemin, son type, un exemple. Un tableau se lit par son
 * premier élément (`items.0.name`) : c'est là qu'on choisit les colonnes d'une liste.
 * @param {unknown} data
 * @returns {{ path: string, type: string, sample: string, length?: number }[]}
 */
export function apiTree(data) {
	/** @type {{ path: string, type: string, sample: string, length?: number }[]} */
	const out = [];
	/** @param {unknown} value @param {string} path @param {number} depth */
	const walk = (value, path, depth) => {
		if (out.length >= TREE_MAX) return;
		if (Array.isArray(value)) {
			if (path)
				out.push({ path, type: 'array', sample: `${value.length} éléments`, length: value.length });
			if (value.length && depth < TREE_DEPTH) walk(value[0], path ? `${path}.0` : '0', depth + 1);
			return;
		}
		if (value && typeof value === 'object') {
			if (path) out.push({ path, type: 'object', sample: '' });
			if (depth >= TREE_DEPTH) return;
			for (const [key, child] of Object.entries(value)) {
				if (/[.\s]/.test(key) || !key) continue;
				walk(child, path ? `${path}.${key}` : key, depth + 1);
			}
			return;
		}
		if (path) {
			out.push({
				path,
				type: value === null ? 'null' : typeof value,
				sample: String(value).slice(0, SAMPLE_MAX)
			});
		}
	};
	walk(data, '', 0);
	return out;
}

/**
 * @typedef {{ path: string, label?: string, format?: string }} ApiField
 * @typedef {{ view?: string, list?: string, fields?: ApiField[] }} ApiOptions
 */

/**
 * Ce que les cartes ont choisi, réunies : les valeurs des chiffres, et les lignes des listes, chaque ligne réduite
 * à ses colonnes.
 * @param {unknown} data
 * @param {ApiOptions[]} cards
 */
export function pickApi(data, cards) {
	/** @type {Record<string, unknown>} */
	const values = {};
	/** @type {Record<string, { total: number, rows: Record<string, unknown>[] }>} */
	const lists = {};
	for (const card of cards) {
		const fields = Array.isArray(card?.fields) ? card.fields : [];
		if (card?.view === 'list') {
			const path = String(card.list ?? '');
			const items = valueAt(data, path);
			if (!Array.isArray(items)) continue;
			const before = lists[path]?.rows ?? [];
			lists[path] = {
				total: items.length,
				rows: items.slice(0, LIST_MAX).map((item, i) => {
					const row = { ...before[i] };
					for (const field of fields) row[field.path] = plain(valueAt(item, field.path));
					return row;
				})
			};
			continue;
		}
		for (const field of fields) values[field.path] = plain(valueAt(data, field.path));
	}
	return { values, lists };
}

/**
 * Les cartes `api` qui lisent une source : celles qui la nomment, ou, sans source nommée, la première source `api`.
 * @param {any[]} widgets
 * @param {string} name
 * @param {boolean} first
 * @returns {ApiOptions[]}
 */
export function apiCardsOf(widgets, name, first) {
	return widgets
		.filter(
			(widget) =>
				widget?.type === 'api' &&
				(Array.isArray(widget.sources) && widget.sources.length
					? widget.sources.includes(name)
					: first)
		)
		.map((widget) => widget.options ?? {});
}

/**
 * Une valeur mise en forme. `auto` : un nombre à la française, oui ou non, le texte tel quel.
 * @param {unknown} value
 * @param {string} [format]
 */
export function formatApi(value, format = 'auto') {
	if (value === null || value === undefined || value === '') return NO_VALUE;
	const n =
		typeof value === 'number'
			? value
			: typeof value === 'string' && value.trim()
				? Number(value)
				: NaN;
	switch (format) {
		case 'bytes':
			return Number.isFinite(n) ? formatBytes(n) : String(value);
		case 'percent':
			// 0,42 ou 42 : sous 1, une fraction.
			return Number.isFinite(n)
				? `${Math.round(Math.abs(n) <= 1 && n !== 0 ? n * 100 : n)} %`
				: String(value);
		case 'duration':
			return Number.isFinite(n) ? formatUptime(n) : String(value);
		case 'date': {
			// Un nombre : des secondes, ou des millisecondes au-delà de l'an 33658.
			const time = Number.isFinite(n) ? (n < 1e12 ? n * 1000 : n) : Date.parse(String(value));
			return Number.isFinite(time)
				? new Date(time).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })
				: String(value);
		}
		case 'number':
			return Number.isFinite(n)
				? n.toLocaleString('fr-FR', { maximumFractionDigits: 2 })
				: String(value);
		case 'text':
			return String(value);
	}
	if (typeof value === 'boolean') return value ? 'oui' : 'non';
	if (typeof value === 'number') return value.toLocaleString('fr-FR', { maximumFractionDigits: 2 });
	return String(value);
}

/**
 * La lecture d'une source `api` : sa réponse entière, à garder côté serveur.
 * @param {{ url: string, header?: string, key?: string, insecure?: boolean }} config
 * @param {(url: string, options?: any) => Promise<any>} json
 * @param {string} name
 */
export function createApi(config, json, name) {
	const headers = config.key ? { [config.header || 'Authorization']: config.key } : {};
	return () => json(config.url, { headers, insecure: config.insecure, label: name });
}
