import { isMap, parseDocument } from 'yaml';

/**
 * Réécrit le YAML modifié en gardant, tel qu'il était, le texte de tout ce qui n'a pas changé.
 *
 * La bibliothèque `yaml` réécrit le fichier entier à sa façon : un `{ … }` écrit sur plusieurs lignes
 * revient sur une seule, les alignements (`sonarr:   {`) disparaissent. Ici, le fichier est découpé en
 * blocs (sections, puis leurs clés, de proche en proche) ; un bloc dont les données n'ont pas bougé
 * reprend son texte d'origine, seul ce qui a changé s'écrit dans le style de la bibliothèque.
 *
 * Garde-fou : relu, le résultat doit donner exactement les mêmes données que l'écriture de la
 * bibliothèque, sinon c'est elle qui sert (une indentation inhabituelle, par exemple).
 * @param {string} original Le texte d'avant les modifications.
 * @param {import('yaml').Document} before Le document lu de ce texte, non modifié.
 * @param {import('yaml').Document} after Le document modifié.
 * @param {import('yaml').ToStringOptions} [options]
 */
export function keepFormat(original, before, after, options) {
	const written = after.toString(options);
	try {
		const merged = mergeBlock(
			lines(original),
			lines(written),
			before.contents,
			after.contents,
			0
		).join('\n');
		const check = parseDocument(merged);
		if (check.errors.length) return written;
		if (JSON.stringify(check.toJSON()) !== JSON.stringify(after.toJSON())) return written;
		return merged.endsWith('\n') ? merged : `${merged}\n`;
	} catch {
		return written;
	}
}

/** @param {string} text */
const lines = (text) => text.replace(/\n$/, '').split('\n');

/** @param {unknown} node */
const dataOf = (node) =>
	JSON.stringify(
		node && typeof node === 'object' && 'toJSON' in node
			? /** @type {any} */ (node).toJSON()
			: (node ?? null)
	);

const KEY_LINE = /^(\s*)(?:"([^"]*)"|'([^']*)'|([^\s#'"\-][^:#]*?))\s*:(?:\s|$)/;

/**
 * Les clés d'un bloc à une indentation donnée : le texte avant la première (l'en-tête du bloc), puis
 * chaque clé avec ses lignes, jusqu'à la suivante. Les commentaires avant une clé restent en fin du
 * bloc précédent, dans l'ancien texte comme dans le nouveau : ils ne se dédoublent pas.
 * @param {string[]} text
 * @param {number} indent
 */
function split(text, indent) {
	/** @type {{ head: string[], keys: { key: string, lines: string[] }[] }} */
	const out = { head: [], keys: [] };
	for (const line of text) {
		const match = KEY_LINE.exec(line);
		if (match && match[1].length === indent) {
			out.keys.push({ key: match[2] ?? match[3] ?? match[4], lines: [line] });
		} else if (out.keys.length) out.keys[out.keys.length - 1].lines.push(line);
		else out.head.push(line);
	}
	return out;
}

/**
 * L'indentation des clés sous la première ligne d'un bloc, ou -1 sans enfant en bloc.
 * @param {string[]} block
 */
function childIndent(block) {
	for (const line of block.slice(1)) {
		if (!line.trim() || line.trim().startsWith('#')) continue;
		return KEY_LINE.test(line) ? line.length - line.trimStart().length : -1;
	}
	return -1;
}

/**
 * @param {string[]} oldText
 * @param {string[]} newText
 * @param {unknown} oldNode
 * @param {unknown} newNode
 * @param {number} indent L'indentation des clés de ce bloc.
 * @returns {string[]}
 */
function mergeBlock(oldText, newText, oldNode, newNode, indent) {
	if (dataOf(oldNode) === dataOf(newNode)) return oldText;
	// Seule une table écrite en bloc se découpe ; une liste ou un `{ … }` qui a changé s'écrit à neuf.
	if (!isMap(oldNode) || !isMap(newNode) || oldNode.flow || newNode.flow) return newText;
	const before = split(oldText, indent);
	const now = split(newText, indent);
	// L'en-tête (commentaires avant la première clé) reste celui du fichier.
	const result = [...before.head];
	for (const { key, lines: block } of now.keys) {
		const old = before.keys.find((entry) => entry.key === key);
		if (!old) {
			result.push(...block);
			continue;
		}
		const oldChild = oldNode.get(key, true);
		const newChild = newNode.get(key, true);
		if (dataOf(oldChild) === dataOf(newChild)) {
			result.push(...old.lines);
			continue;
		}
		const deeper = childIndent(block);
		if (deeper > indent && deeper === childIndent(old.lines) && isMap(newChild)) {
			// La ligne de la clé reste celle du fichier : son commentaire et son alignement aussi.
			const inner = mergeBlock(old.lines.slice(1), block.slice(1), oldChild, newChild, deeper);
			result.push(old.lines[0], ...inner);
		} else result.push(...block);
	}
	return result;
}
