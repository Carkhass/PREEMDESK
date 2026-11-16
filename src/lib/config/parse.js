import * as v from 'valibot';
import { Document, LineCounter, parseDocument } from 'yaml';
import { explainIssue, explainYamlError } from './explain.js';
import { cardSourceErrors } from './instances.js';
import { interpolate } from './interpolate.js';
import { ConfigSchema } from './schema.js';

/**
 * @typedef {{ key: string, line: number | null, message: string }} ConfigError
 */

/**
 * @param {(string | number)[]} path
 * @param {Document} doc
 * @param {LineCounter} lines
 */
function lineOf(path, doc, lines) {
	for (let depth = path.length; depth > 0; depth -= 1) {
		const node = /** @type {any} */ (doc.getIn(path.slice(0, depth), true));
		if (node?.range) return lines.linePos(node.range[0]).line;
	}
	return null;
}

/**
 * Lit le YAML, interpole les secrets et valide, sans toucher au disque.
 * Une erreur nomme sa clé et sa ligne, jamais une valeur : un secret ne peut pas y fuiter.
 * @param {string} text
 * @param {Record<string, string | undefined>} env
 * @returns {{ config: any, errors: ConfigError[] }}
 */
export function parseConfigText(text, env) {
	const lines = new LineCounter();
	const doc = parseDocument(text, { lineCounter: lines });
	if (doc.errors.length) {
		// Une faute en entraîne souvent d'autres sur la même ligne : la première suffit.
		const seen = new Set();
		return {
			config: null,
			errors: doc.errors
				.map((error) => ({
					key: 'yaml',
					line: error.linePos?.[0].line ?? null,
					message: explainYamlError(error)
				}))
				.filter(({ line }) => !seen.has(line) && seen.add(line))
		};
	}

	/** @type {{ path: (string | number)[], message: string }[]} */
	const missing = [];
	const raw = interpolate(doc.toJS(), env, missing);
	// Le fond logo est retiré : une config qui l'a gardé retrouve le fond rétro.
	if (raw?.appearance?.background === 'logo') raw.appearance.background = 'retro';
	const result = v.safeParse(ConfigSchema, raw);
	// Une variable absente laisse une valeur vide : l'erreur de validation qui suit ne dirait rien de plus.
	const unset = new Set(missing.map(({ path }) => path.join('.')));
	const invalid = result.success
		? []
		: result.issues
				.map((issue) => {
					const path = (issue.path ?? []).map((/** @type {{ key: any }} */ item) => item.key);
					return { path, message: explainIssue(issue, ConfigSchema, path) };
				})
				.filter(({ path }) => !unset.has(path.join('.')));

	// Une config valide peut encore donner à une carte une source qui n'existe pas ou ne lui va pas.
	const sourcing = result.success && !invalid.length ? cardSourceErrors(result.output) : [];
	const errors = [...missing, ...invalid, ...sourcing].map(({ path, message }) => ({
		key: path.join('.') || 'racine',
		line: lineOf(path, doc, lines),
		message
	}));
	return { config: errors.length || !result.success ? null : result.output, errors };
}
