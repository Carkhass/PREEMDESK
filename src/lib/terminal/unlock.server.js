import { createHash, randomBytes } from 'node:crypto';
import {
	checkAdmin,
	isReadOnly,
	isTerminalOff,
	readPassword,
	readTerminalPassword
} from '#lib/config/load.server.js';
import { checkPassword, createThrottle } from '#lib/auth/session.server.js';

/**
 * Le verrou du terminal. Par défaut, la carte n'est qu'un journal ; UNLOCK, avec le mot de passe admin
 * redemandé (ou l'ancien mot de passe à part, `PREEMDESK_TERMINAL_PASSWORD`, s'il est encore posé),
 * ouvre le shell pour ce navigateur seul. Le serveur garde les déverrouillages en mémoire : un redémarrage, un changement de
 * mot de passe ou 15 minutes sans rien taper referment tout.
 */
export const UNLOCK_COOKIE = 'preemdesk_terminal';
/** Sans rien taper pendant ce temps, le terminal se reverrouille. */
export const IDLE_MS = 15 * 60 * 1000;
/** Même actif, un déverrouillage ne dure pas plus d'une journée de travail. */
export const MAX_MS = 8 * 60 * 60 * 1000;

/** @param {string} text */
const digest = (text) => createHash('sha256').update(text).digest('hex');

/** Ce qui ouvre le terminal : l'ancien mot de passe à part s'il est posé, sinon celui de l'admin. */
const terminalKey = () => readTerminalPassword() ?? readPassword();

/**
 * Le mot de passe donné ouvre-t-il le terminal ?
 * @param {unknown} given
 */
export async function checkTerminal(given) {
	const own = readTerminalPassword();
	return own ? checkPassword(given, own) : checkAdmin(given);
}

/**
 * Sur `globalThis` : le rechargement à chaud ne referme pas les sessions en cours.
 * @type {{ __preemdeskUnlock?: { tokens: Map<string, { created: number, active: number, key: string }>, throttle: ReturnType<typeof createThrottle> } }}
 */
const holder = /** @type {any} */ (globalThis);

function store() {
	holder.__preemdeskUnlock ??= { tokens: new Map(), throttle: createThrottle() };
	return holder.__preemdeskUnlock;
}

/**
 * Ce qui tient le terminal fermé, que la carte dit à la place du formulaire : pas de mot de passe à
 * lui, ou l'écriture coupée. `null` s'il peut s'ouvrir. (De l'extérieur, la garde des zones répond
 * avant : la carte le sait à son refus.)
 * @returns {'off' | 'password' | 'readonly' | null}
 */
export function terminalClosedBy() {
	if (isTerminalOff()) return 'off';
	if (!terminalKey()) return 'password';
	if (isReadOnly()) return 'readonly';
	return null;
}

/** Le terminal peut-il s'ouvrir : un mot de passe à lui, et l'écriture permise. */
export const terminalAvailable = () => terminalClosedBy() === null;

/**
 * Un nouveau déverrouillage, après vérification du mot de passe par l'appelant.
 * @param {number} [now]
 */
export function unlock(now = Date.now()) {
	const token = randomBytes(32).toString('base64url');
	store().tokens.set(token, {
		created: now,
		active: now,
		key: digest(terminalKey() ?? '')
	});
	return token;
}

/**
 * Le déverrouillage tient-il encore ? Il tombe avec l'inactivité, l'âge, un nouveau mot de passe ou
 * le mode lecture seule.
 * @param {string | undefined} token
 * @param {number} [now]
 */
export function isUnlocked(token, now = Date.now()) {
	if (!token) return false;
	const { tokens } = store();
	const entry = tokens.get(token);
	if (!entry) return false;
	const password = terminalKey();
	const stale =
		!password ||
		isReadOnly() ||
		isTerminalOff() ||
		entry.key !== digest(password) ||
		now - entry.active > IDLE_MS ||
		now - entry.created > MAX_MS;
	if (stale) tokens.delete(token);
	return !stale;
}

/**
 * Quelque chose a été tapé : l'inactivité repart de zéro.
 * @param {string} token
 * @param {number} [now]
 */
export function touch(token, now = Date.now()) {
	const entry = store().tokens.get(token);
	if (entry) entry.active = now;
}

/** @param {string | undefined} token */
export function lock(token) {
	if (token) store().tokens.delete(token);
}

export const unlockThrottle = () => store().throttle;

/**
 * La valeur d'un cookie dans l'en-tête brut d'une requête (celle du WebSocket n'a pas d'API Cookies).
 * @param {string | undefined} header
 * @param {string} name
 */
export function cookieValue(header, name) {
	for (const part of (header ?? '').split(';')) {
		const at = part.indexOf('=');
		if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
	}
	return undefined;
}
