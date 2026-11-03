import * as v from 'valibot';
import { Document, LineCounter, parseDocument } from 'yaml';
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
		return {
			config: null,
			errors: doc.errors.map((error) => ({
				key: 'yaml',
				line: error.linePos?.[0].line ?? null,
				message: error.code === 'BAD_INDENT' ? 'indentation incorrecte' : `syntaxe : ${error.code}`
			}))
		};
	}

	/** @type {{ path: (string | number)[], message: string }[]} */
	const missing = [];
	const raw = interpolate(doc.toJS(), env, missing);
	const result = v.safeParse(ConfigSchema, raw);
	const invalid = result.success
		? []
		: result.issues.map((issue) => ({
				path: (issue.path ?? []).map((/** @type {{ key: any }} */ item) => item.key),
				message: `attendu ${issue.expected ?? 'une autre valeur'}`
			}));

	const errors = [...missing, ...invalid].map(({ path, message }) => ({
		key: path.join('.') || 'racine',
		line: lineOf(path, doc, lines),
		message
	}));
	return { config: errors.length || !result.success ? null : result.output, errors };
}
