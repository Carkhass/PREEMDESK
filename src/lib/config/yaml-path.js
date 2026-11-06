/**
 * Où se trouve le curseur dans un fichier YAML : le chemin de la clé, sans analyser tout le
 * document. Sert à l'aide et à la complétion de l'éditeur, y compris dans un fichier en cours de
 * frappe que la lib `yaml` refuserait. Gère le style en blocs et les `{ … }` / `[ … ]` d'une ligne.
 * Un élément de liste s'écrit `*` dans le chemin.
 *
 * @typedef {(string)[]} KeyPath
 * @typedef {{
 *   container: KeyPath,
 *   slot: 'key' | 'value' | 'none',
 *   key: string | null,
 *   partial: string,
 *   from: number
 * }} Spot
 */

/** Une clé simple, telle qu'on l'écrit dans ce fichier. */
const KEY = /^[\w$-]+$/;

/**
 * Découpe le début d'une ligne : indentation, tirets de liste, puis le contenu.
 * @param {string} line
 */
function head(line) {
	let at = 0;
	while (line[at] === ' ') at += 1;
	const first = at;
	/** @type {number[]} */
	const dashes = [];
	while (line[at] === '-' && (line[at + 1] === ' ' || at + 1 === line.length)) {
		dashes.push(at);
		at += 1;
		while (line[at] === ' ') at += 1;
	}
	return { first, dashes, start: at };
}

/** @param {string} line */
const isBlank = (line) => /^\s*(#.*)?$/.test(line);

/**
 * La clé qui ouvre une ligne, si elle en a une : `nom:` suivi d'un espace, d'un commentaire ou de rien.
 * @param {string} line
 * @param {number} start
 */
function lineKey(line, start) {
	const match = /^(["']?)([^"':#{}[\],]+?)\1:(?=\s|$)/.exec(line.slice(start));
	return match ? match[2].trim() : null;
}

/**
 * Le chemin des blocs qui contiennent une ligne, en remontant par l'indentation.
 * @param {string[]} lines
 * @param {number} index Ligne du curseur.
 * @param {number} threshold Colonne à partir de laquelle on est dans le bloc courant.
 * @returns {KeyPath}
 */
function blockPath(lines, index, threshold) {
	/** @type {KeyPath} */
	const path = [];
	let limit = threshold;
	for (let i = index - 1; i >= 0 && limit > 0; i -= 1) {
		const line = lines[i];
		if (isBlank(line)) continue;
		const { first, dashes, start } = head(line);
		if (first >= limit) continue;
		const key = lineKey(line, start);
		/** @type {KeyPath} */
		const segments = dashes.filter((column) => column < limit).map(() => '*');
		if (key && start < limit) segments.push(key);
		path.unshift(...segments);
		limit = first;
	}
	return path;
}

/**
 * Lit le contenu d'une ligne jusqu'au curseur : quels `{` et `[` sont ouverts, et à quelle place
 * on se trouve dans le dernier.
 * @param {string} text Le contenu, après l'indentation et les tirets.
 * @param {number} end Position du curseur dans ce contenu.
 */
function scan(text, end) {
	/** @type {{ kind: 'map' | 'seq', key: string | null, expectKey: boolean, keyStart: number }[]} */
	const stack = [{ kind: 'map', key: null, expectKey: true, keyStart: 0 }];
	/** @type {(string | null)[]} */
	const path = [];
	let quote = '';
	for (let i = 0; i < end; i += 1) {
		const ch = text[i];
		const top = stack[stack.length - 1];
		if (quote) {
			if (ch === quote) quote = '';
			continue;
		}
		if (ch === '#' && (i === 0 || text[i - 1] === ' ')) return null;
		if (ch === '"' || ch === "'") {
			if (!top.expectKey || text.slice(top.keyStart, i).trim() === '') quote = ch;
			continue;
		}
		if (ch === ':' && top.kind === 'map' && top.expectKey && /[\s,}\]]/.test(text[i + 1] ?? ' ')) {
			top.key = text.slice(top.keyStart, i).trim().replace(/^["']|["']$/g, '');
			top.expectKey = false;
		} else if (ch === '{' || ch === '[') {
			// `- { … }` : l'accolade est l'élément lui-même, déjà compté par son tiret.
			path.push(top.kind === 'seq' ? '*' : top.key);
			stack.push({ kind: ch === '{' ? 'map' : 'seq', key: null, expectKey: ch === '{', keyStart: i + 1 });
		} else if ((ch === '}' || ch === ']') && stack.length > 1) {
			stack.pop();
			path.pop();
			const parent = stack[stack.length - 1];
			parent.expectKey = false;
		} else if (ch === ',' && stack.length > 1) {
			top.key = null;
			top.expectKey = top.kind === 'map';
			top.keyStart = i + 1;
		}
	}
	return {
		path: /** @type {KeyPath} */ (path.filter((segment) => segment !== null)),
		top: stack[stack.length - 1]
	};
}

/**
 * Le chemin et la place du curseur.
 * @param {string} text Tout le fichier.
 * @param {number} offset Position du curseur.
 * @returns {Spot}
 */
export function locate(text, offset) {
	const before = text.slice(0, offset);
	const index = before.split('\n').length - 1;
	const lines = text.split('\n');
	const line = lines[index] ?? '';
	const column = offset - (before.lastIndexOf('\n') + 1);
	const { first, dashes, start } = head(line);
	const none = { container: [], slot: /** @type {const} */ ('none'), key: null, partial: '', from: offset };

	// Sur une ligne vide, ou dans l'indentation : le curseur fixe lui-même le niveau.
	const empty = start >= line.length || column < first;
	const threshold = empty ? Math.min(column, line.length) : first;
	const base = blockPath(lines, index, threshold);
	if (empty) return { container: base, slot: 'key', key: null, partial: '', from: offset };

	if (column < start) return none;
	const inline = dashes.map(() => '*');
	const scanned = scan(line.slice(start), column - start);
	if (!scanned) return none;
	const { path, top } = scanned;
	const container = [...base, ...inline, ...path];
	const valueStart = line.slice(0, column).search(/\S*$/);
	const word = line.slice(valueStart, column).replace(/^[[,]/, '');
	// Dans `[ … ]`, chaque valeur est un élément de la liste.
	if (top.kind === 'seq') {
		return { container, slot: 'value', key: '*', partial: word, from: offset - word.length };
	}
	if (top.expectKey) {
		const typed = line.slice(start + top.keyStart, column);
		const partial = typed.trimStart();
		if (!KEY.test(partial) && partial !== '') return none;
		return { container, slot: 'key', key: null, partial, from: offset - partial.length };
	}
	return { container, slot: 'value', key: top.key, partial: word, from: offset - word.length };
}

/**
 * Le chemin complet de la clé ou de la valeur sous le curseur, pour l'aide au survol.
 * @param {string} text
 * @param {number} offset
 * @returns {{ path: KeyPath, from: number, to: number } | null}
 */
export function pathAt(text, offset) {
	const isWord = (/** @type {string | undefined} */ ch) => !!ch && /[\w$-]/.test(ch);
	let from = offset;
	let to = offset;
	while (isWord(text[from - 1])) from -= 1;
	while (isWord(text[to])) to += 1;
	if (from === to) return null;
	const word = text.slice(from, to);
	const spot = locate(text, from);
	// Une clé : le mot est suivi de deux-points.
	if (spot.slot === 'key' && /^\s*:(\s|$)/.test(text.slice(to, to + 2) + ' ')) {
		return { path: [...spot.container, word], from, to };
	}
	if (spot.slot === 'value' && spot.key) {
		return { path: [...spot.container, spot.key], from, to };
	}
	return null;
}
