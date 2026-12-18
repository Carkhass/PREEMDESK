/**
 * Les journaux d'un conteneur, pour la boîte noire : découpés, masqués, réunis, tenus dans un budget.
 * Tout ici est pur ; la lecture est dans `portainer.js`.
 *
 * @typedef {{ t: number, text: string }} Line Une ligne : son heure en millisecondes, son texte.
 * @typedef {{ t: number, last: number, n: number, text: string, err: boolean }} Row Des lignes semblables réunies.
 */

export const MASK = '[MASQUÉ]';
/** Ce qu'une capture garde du journal de la racine, et de chaque autre conteneur. */
export const ROOT_CHARS = 12000;
export const OTHER_CHARS = 4000;
const MAX_LINE = 400;

/**
 * La réponse de Docker : des trames (8 octets d'en-tête, dont la taille) mêlant sortie et erreurs, ou le
 * texte nu d'un conteneur à terminal.
 * @param {Buffer} buffer
 * @param {boolean} [tty]
 */
export function demuxLogs(buffer, tty = false) {
	if (tty) return buffer.toString('utf8');
	const parts = [];
	for (let at = 0; at + 8 <= buffer.length;) {
		const size = buffer.readUInt32BE(at + 4);
		parts.push(buffer.subarray(at + 8, at + 8 + size));
		at += 8 + size;
	}
	return Buffer.concat(parts).toString('utf8');
}

const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/g; // eslint-disable-line no-control-regex
/** L'heure que l'application écrit elle-même en tête de ligne : celle de Docker suffit. */
const OWN_TIME =
	/^\[?\d{4}[-/]\d\d[-/]\d\d[T ]\d\d:\d\d:\d\d(?:[.,]\d+)?(?:Z|\s?[+-]\d\d:?\d\d)?\]?[\s|:-]*/;

/**
 * Le texte demandé avec `timestamps=1`, ligne par ligne, sans couleurs.
 * @param {string} text
 * @returns {Line[]}
 */
export function parseLines(text) {
	return text.split('\n').flatMap((raw) => {
		const at = raw.indexOf(' ');
		const t = Date.parse(raw.slice(0, at));
		if (at < 0 || Number.isNaN(t)) return [];
		const line = raw
			.slice(at + 1)
			.replace(ANSI, '')
			.replace(OWN_TIME, '')
			.trimEnd();
		return line ? [{ t, text: line }] : [];
	});
}

/** @type {[RegExp, string][]} */
const SECRETS = [
	// `user:motdepasse@hôte` dans une adresse.
	[/(\/\/[^\s/:@]+:)[^\s/@]+(@)/g, `$1${MASK}$2`],
	[/\b(bearer|basic)\s+[\w.~+/=-]{8,}/gi, `$1 ${MASK}`],
	[/\beyJ[\w-]{8,}\.[\w-]{8,}(?:\.[\w-]*)?/g, MASK],
	[
		/((?:pass(?:word|wd|phrase)?|pwd|secret|token|api[_-]?key|auth[_-]?key|credential|cookie)["']?\s*[=:]\s*["']?)[^\s"',;&}]+/gi,
		`$1${MASK}`
	]
];

/**
 * Masque les valeurs connues, à l'exact, puis ce qui ressemble à un secret. Rien n'est écrit avant.
 * @param {string} text
 * @param {string[]} values
 */
export function maskSecrets(text, values) {
	let out = text;
	for (const value of values) out = out.replaceAll(value, MASK);
	for (const [pattern, by] of SECRETS) out = out.replace(pattern, by);
	return out;
}

const ERROR =
	/\b(?:error|err|fatal|critical|crit|panic|exception|traceback|fail(?:ed|ure)?|denied|refused|timed? ?out|unable|cannot|killed)\b/i;

/** Une ligne qui ressemble à une erreur, pour la mettre en avant. @param {string} text */
export const isErrorLine = (text) => ERROR.test(text);

/**
 * Ajoute les nouvelles lignes d'un relevé en direct sans doubler celles qui tombent dans la même seconde
 * que la dernière déjà reçue (`since` de Docker est en secondes entières).
 * @template {{ t: number, text: string }} T
 * @param {T[]} existing
 * @param {T[]} incoming
 * @param {{ lastT?: number, seenAtLast?: Map<string, number>, max?: number }} [options]
 * @returns {{ lines: T[], lastT: number, seenAtLast: Map<string, number>, added: number }}
 */
export function appendLiveLines(
	existing,
	incoming,
	{ lastT = 0, seenAtLast = new Map(), max = 1000 } = {}
) {
	if (!incoming.length) return { lines: existing, lastT, seenAtLast, added: 0 };
	const skip = new Map(seenAtLast);
	let nextT = lastT;
	/** @type {Map<string, number>} */
	let nextSeen = new Map(seenAtLast);
	/** @type {T[]} */
	const fresh = [];
	for (const line of incoming) {
		if (line.t < lastT) continue;
		if (line.t === lastT) {
			const left = skip.get(line.text) ?? 0;
			if (left > 0) {
				skip.set(line.text, left - 1);
				continue;
			}
		}
		fresh.push(line);
		if (line.t > nextT) {
			nextT = line.t;
			nextSeen = new Map([[line.text, 1]]);
		} else if (line.t === nextT) {
			nextSeen.set(line.text, (nextSeen.get(line.text) ?? 0) + 1);
		}
	}
	if (!fresh.length) return { lines: existing, lastT, seenAtLast, added: 0 };
	const merged = existing.concat(fresh);
	const lines = merged.length > max ? merged.slice(merged.length - max) : merged;
	return { lines, lastT: nextT, seenAtLast: nextSeen, added: fresh.length };
}

/**
 * Deux lignes semblables : mêmes mots, nombres et identifiants mis à part.
 * @param {string} text
 */
const shape = (text) => text.toLowerCase().replace(/[0-9a-f]{8,}|\d+/g, '#');

/**
 * Les lignes réunies, celles d'avant la chute à part de celles d'après ; les plus proches d'elle d'abord
 * gardées (une erreur l'emporte sur une ligne ordinaire), puis remises dans l'ordre.
 * @param {Line[]} lines
 * @param {number} fall
 * @param {number} [budget]
 * @returns {Row[]}
 */
export function groupLines(lines, fall, budget = ROOT_CHARS) {
	/** @type {Map<string, Row>} */
	const groups = new Map();
	for (const { t, text: full } of lines) {
		// Coupée après le masquage : un secret à cheval sur la coupe ne passe pas.
		const text = full.slice(0, MAX_LINE);
		const key = `${t < fall ? 'a' : 'b'}${shape(text)}`;
		const row = groups.get(key);
		if (row) {
			row.n += 1;
			row.last = Math.max(row.last, t);
		} else groups.set(key, { t, last: t, n: 1, text, err: ERROR.test(text) });
	}
	const far = (/** @type {Row} */ row) =>
		Math.min(Math.abs(row.t - fall), Math.abs(row.last - fall)) / (row.err ? 10 : 1);
	let left = budget;
	return [...groups.values()]
		.sort((a, b) => far(a) - far(b))
		.filter((row) => (left -= row.text.length + 24) >= 0)
		.sort((a, b) => a.t - b.t);
}

/**
 * Le journal complété au rétablissement : une ligne déjà vue après la chute se compte avec elle.
 * @param {Row[]} rows
 * @param {Row[]} more
 * @param {number} fall
 */
export function mergeRows(rows, more, fall) {
	const out = rows.map((row) => ({ ...row }));
	for (const row of more) {
		const known = out.find((old) => old.t >= fall && shape(old.text) === shape(row.text));
		if (known) {
			known.n += row.n;
			known.last = Math.max(known.last, row.last);
		} else out.push(row);
	}
	return out.sort((a, b) => a.t - b.t);
}
