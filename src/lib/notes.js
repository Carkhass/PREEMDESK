/**
 * Notes en Markdown, sans dépendance ni `{@html}` : le texte devient des blocs que le composant
 * affiche lui-même. Le fichier reste du Markdown ordinaire, lisible et modifiable par Obsidian.
 *
 * @typedef {{ t: 'text' | 'bold' | 'italic' | 'strike' | 'code' | 'wiki', v: string } | { t: 'link', v: string, href: string }} Inline
 * @typedef {(
 *   { type: 'heading', level: number, parts: Inline[] } |
 *   { type: 'task', depth: number, checked: boolean, line: number, parts: Inline[] } |
 *   { type: 'item', depth: number, mark: string, parts: Inline[] } |
 *   { type: 'quote', parts: Inline[] } |
 *   { type: 'paragraph', parts: Inline[] } |
 *   { type: 'code', text: string } |
 *   { type: 'rule' }
 * )} Block
 */

/** Le fichier d'une carte de notes qui n'en nomme pas. */
export const DEFAULT_NOTE = 'notes.md';
/** Au-delà, la note ne s'affiche ni ne s'écrit : une carte n'est pas un éditeur de livres. */
export const MAX_NOTE_CHARS = 200_000;

const NOTE_FILE = /^(?![\\/])(?!(?:.*\/)?\.{1,2}(?:\/|$))[^\\:*?"<>|\0]+\.md$/i;

/**
 * Un fichier de note valable : un chemin relatif en `.md`, qui ne remonte jamais au-dessus du dossier.
 * @param {unknown} name
 * @returns {name is string}
 */
export const isNoteFile = (name) =>
	typeof name === 'string' && name.length <= 200 && NOTE_FILE.test(name);

/**
 * Le nom court d'une note, pour le titre de sa carte.
 * @param {string} file
 */
export const noteTitle = (file) => file.replace(/\.md$/i, '').split('/').pop();

/**
 * Les fichiers que les cartes de la config lisent : les seuls que l'API accepte d'écrire. La note
 * par défaut en fait toujours partie : une carte ajoutée à l'instant s'en sert.
 * @param {any} config
 * @returns {string[]}
 */
export function noteFilesOf(config) {
	const { desktop, wide, desks = [] } = config.layouts ?? {};
	const layouts = [desktop, wide, ...desks, ...desks.map((/** @type {any} */ d) => d.wide)]
		.filter(Boolean)
		.flatMap((/** @type {any} */ layout) => [layout, ...(layout.screens ?? [])]);
	const named = layouts
		.flatMap((/** @type {any} */ layout) => layout.widgets ?? [])
		.filter((/** @type {any} */ widget) => widget.type === 'notes')
		.map((/** @type {any} */ widget) => widget.options?.file)
		.filter(isNoteFile);
	return [...new Set([DEFAULT_NOTE, ...named])];
}

const INLINE =
	/\*\*(.+?)\*\*|__(.+?)__|(?<![\w*])\*(?![\s*])(.+?)\*|(?<![\w_])_(?![\s_])(.+?)_(?!\w)|~~(.+?)~~|`([^`]+)`|\[\[([^\]|]+)(?:\|([^\]]+))?\]\]|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<]+)/g;

/**
 * Le gras, l'italique, le code, les liens. Seul http(s) devient un lien : jamais `javascript:`.
 * @param {string} text
 * @returns {Inline[]}
 */
export function parseInline(text) {
	/** @type {Inline[]} */
	const parts = [];
	let last = 0;
	for (const match of text.matchAll(INLINE)) {
		let end = match.index + match[0].length;
		/** @type {Inline} */
		let part;
		const [, bold, bold2, italic, italic2, strike, code, wiki, alias, label, href, bare] = match;
		if (bold ?? bold2) part = { t: 'bold', v: bold ?? bold2 };
		else if (italic ?? italic2) part = { t: 'italic', v: italic ?? italic2 };
		else if (strike) part = { t: 'strike', v: strike };
		else if (code) part = { t: 'code', v: code };
		else if (wiki) part = { t: 'wiki', v: alias ?? wiki };
		else if (label) part = { t: 'link', v: label, href };
		else {
			// La ponctuation qui suit une adresse appartient à la phrase.
			const url = bare.replace(/[.,;:!?)]+$/, '');
			end = match.index + url.length;
			part = { t: 'link', v: url, href: url };
		}
		if (match.index > last) parts.push({ t: 'text', v: text.slice(last, match.index) });
		parts.push(part);
		last = end;
	}
	if (last < text.length) parts.push({ t: 'text', v: text.slice(last) });
	return parts;
}

const TASK = /^(\s*)[-*+]\s+\[([ xX])\]\s?(.*)$/;
const ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const depthOf = (/** @type {string} */ indent) =>
	Math.floor(indent.replace(/\t/g, '  ').length / 2);

/**
 * Découpe une note en blocs. L'en-tête YAML d'Obsidian (`---` en première ligne) ne s'affiche pas.
 * @param {string} text
 * @returns {Block[]}
 */
export function parseNote(text) {
	const lines = text.split(/\r?\n/);
	/** @type {Block[]} */
	const blocks = [];
	let i = 0;
	if (lines[0]?.trim() === '---') {
		const close = lines.findIndex((line, at) => at > 0 && line.trim() === '---');
		if (close > 0) i = close + 1;
	}
	/** @type {string[]} */
	let paragraph = [];
	const flush = () => {
		if (paragraph.length)
			blocks.push({ type: 'paragraph', parts: parseInline(paragraph.join(' ')) });
		paragraph = [];
	};
	for (; i < lines.length; i += 1) {
		const line = lines[i];
		const trimmed = line.trim();
		if (trimmed.startsWith('```')) {
			flush();
			const body = [];
			for (i += 1; i < lines.length && !lines[i].trim().startsWith('```'); i += 1)
				body.push(lines[i]);
			blocks.push({ type: 'code', text: body.join('\n') });
			continue;
		}
		const heading = /^(#{1,6})\s+(.*)$/.exec(trimmed);
		const task = TASK.exec(line);
		const item = ITEM.exec(line);
		if (!trimmed) flush();
		else if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
			flush();
			blocks.push({ type: 'rule' });
		} else if (heading) {
			flush();
			blocks.push({ type: 'heading', level: heading[1].length, parts: parseInline(heading[2]) });
		} else if (task) {
			flush();
			blocks.push({
				type: 'task',
				depth: depthOf(task[1]),
				checked: task[2] !== ' ',
				line: i,
				parts: parseInline(task[3])
			});
		} else if (item) {
			flush();
			blocks.push({
				type: 'item',
				depth: depthOf(item[1]),
				mark: /\d/.test(item[2]) ? item[2] : '•',
				parts: parseInline(item[3])
			});
		} else if (trimmed.startsWith('>')) {
			flush();
			blocks.push({ type: 'quote', parts: parseInline(trimmed.replace(/^>\s?/, '')) });
		} else paragraph.push(trimmed);
	}
	flush();
	return blocks;
}

/**
 * Coche ou décoche la tâche d'une ligne, sans toucher au reste du fichier.
 * @param {string} text
 * @param {number} line Numéro de la ligne, à partir de 0.
 */
export function toggleTask(text, line) {
	const lines = text.split('\n');
	if (lines[line] === undefined) return text;
	lines[line] = lines[line].replace(
		/^(\s*[-*+]\s+\[)([ xX])(\])/,
		(_, open, mark, close) => `${open}${mark === ' ' ? 'x' : ' '}${close}`
	);
	return lines.join('\n');
}
