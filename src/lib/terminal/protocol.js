/**
 * Ce que se disent la carte Terminal et le serveur sur le WebSocket. Le navigateur envoie du JSON :
 * ce qu'on tape (`d`) et la taille de la fenêtre (`r`). Le serveur renvoie la sortie du shell telle
 * quelle, en binaire, et ses avis en JSON : `ready`, `error`, `locked`.
 */

/** L'adresse du WebSocket, sous `/api/terminal` comme le cookie de déverrouillage. */
export const SOCKET_PATH = '/api/terminal/socket';
/** Un collage plus long passe en plusieurs messages. */
export const MAX_INPUT = 16 * 1024;
export const COLS = { min: 2, max: 500 };
export const ROWS = { min: 1, max: 200 };

/**
 * @typedef {{ t: 'd', d: string } | { t: 'r', cols: number, rows: number }} ClientMessage
 */

/** @param {unknown} value @param {{ min: number, max: number }} range */
const within = (value, range) =>
	Number.isInteger(value) &&
	/** @type {number} */ (value) >= range.min &&
	/** @type {number} */ (value) <= range.max;

/**
 * Un message du navigateur, ou `null` s'il ne ressemble à rien de prévu : il est alors ignoré.
 * @param {unknown} raw
 * @returns {ClientMessage | null}
 */
export function parseClientMessage(raw) {
	if (typeof raw !== 'string' || raw.length > MAX_INPUT + 64) return null;
	/** @type {any} */
	let message;
	try {
		message = JSON.parse(raw);
	} catch {
		return null;
	}
	if (message?.t === 'd' && typeof message.d === 'string' && message.d.length <= MAX_INPUT) {
		return { t: 'd', d: message.d };
	}
	if (message?.t === 'r' && within(message.cols, COLS) && within(message.rows, ROWS)) {
		return { t: 'r', cols: message.cols, rows: message.rows };
	}
	return null;
}

/**
 * La taille demandée à l'ouverture, bornée ; 80 × 24 par défaut.
 * @param {URLSearchParams} params
 */
export function sizeOf(params) {
	const cols = Number(params.get('cols'));
	const rows = Number(params.get('rows'));
	return { cols: within(cols, COLS) ? cols : 80, rows: within(rows, ROWS) ? rows : 24 };
}

/**
 * Ce qu'envoie une touche de la barre du téléphone, qui n'a ni Échap, ni Tab, ni flèches.
 * @type {Record<string, string>}
 */
export const KEYS = {
	esc: '\x1b',
	tab: '\t',
	up: '\x1b[A',
	down: '\x1b[B',
	right: '\x1b[C',
	left: '\x1b[D'
};

/**
 * Ctrl + une lettre, comme le ferait un clavier : Ctrl+C donne le caractère 3. Autre chose passe tel quel.
 * @param {string} text
 */
export function withCtrl(text) {
	if (text.length !== 1) return text;
	const code = text.toUpperCase().charCodeAt(0);
	return code >= 64 && code <= 95 ? String.fromCharCode(code - 64) : text;
}
