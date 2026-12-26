import { t } from '#lib/i18n/t.js';
import { toJsonSchema } from '@valibot/to-json-schema';
import { describeKey } from './key-docs.js';
import { ConfigSchema } from './schema.js';

/**
 * Le schéma JSON de `preemdesk.yaml`, tiré du schéma valibot, pour un éditeur (VS Code et l'extension
 * YAML de Red Hat) : complétion, valeurs permises, erreurs soulignées, et au survol la description de
 * `key-docs.js`. Ce que JSON Schema ne sait pas dire (vérifications croisées, `${VAR}` à la place d'un
 * nombre) reste au serveur, qui relit le fichier de toute façon.
 */
export function configJsonSchema() {
	const schema = /** @type {any} */ (
		toJsonSchema(ConfigSchema, { errorMode: 'ignore', typeMode: 'input' })
	);
	describe(schema, []);
	return {
		$schema: schema.$schema,
		$id: 'https://preemdesk.local/preemdesk.schema.json',
		title: 'Preemdesk',
		description: t('Configuration de Preemdesk (config/preemdesk.yaml).'),
		...Object.fromEntries(Object.entries(schema).filter(([key]) => key !== '$schema'))
	};
}

/**
 * Ajoute à chaque clé la description de `key-docs.js`, son défaut et ses bornes. Une liste ou un
 * bloc libre (`providers.<nom>`) se décrit sous `*`.
 * @param {any} node
 * @param {string[]} path
 */
function describe(node, path) {
	if (!node || typeof node !== 'object') return;
	if (path.length) {
		const doc = describeKey(path);
		const text = [
			doc?.text,
			doc?.fallback ? t('Défaut : {fallback}.', { fallback: doc.fallback }) : '',
			doc?.range ? t('De {range} à {range2}.', { range: doc.range[0], range2: doc.range[1] }) : ''
		]
			.filter(Boolean)
			.join(' ');
		if (text && !node.description) node.description = text;
	}
	for (const [key, child] of Object.entries(node.properties ?? {})) describe(child, [...path, key]);
	if (node.items) describe(node.items, [...path, '*']);
	if (typeof node.additionalProperties === 'object') describe(node.additionalProperties, [...path, '*']);
	for (const list of ['anyOf', 'oneOf', 'allOf']) {
		for (const option of node[list] ?? []) describe(option, path);
	}
	// Le serveur remplace `${VAR}` avant de vérifier : un champ à motif (adresse…) accepte aussi une référence.
	if (node.type === 'string' && node.pattern) {
		const { description, ...rest } = node;
		for (const key of Object.keys(node)) delete node[key];
		Object.assign(node, description ? { description } : {}, {
			anyOf: [rest, { type: 'string', pattern: REFERENCE }]
		});
	}
}

const REFERENCE = '\\$\\{[A-Za-z_][A-Za-z0-9_]*\\}';
