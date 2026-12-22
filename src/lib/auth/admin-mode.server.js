import { createHash, randomBytes } from 'node:crypto';
import { isReadOnly, readPassword } from '#lib/config/load.server.js';
import { createThrottle } from './session.server.js';

/**
 * Le mode admin : un seul déverrouillage pour toute l'interface (le terminal, puis les actions). Le mot
 * de passe admin, redemandé, l'ouvre pour ce navigateur seul. Le serveur garde les déverrouillages en
 * mémoire : un redémarrage, un changement de mot de passe ou 15 minutes sans rien faire referment tout.
 */
export const ADMIN_COOKIE = 'preemdesk_admin';
/** Sans frappe dans le shell ni action pendant ce temps, le mode admin se referme. */
export const IDLE_MS = 15 * 60 * 1000;
/** Même actif, un déverrouillage ne dure pas plus d'une journée de travail. */
export const MAX_MS = 8 * 60 * 60 * 1000;

/** @param {string} text */
const digest = (text) => createHash('sha256').update(text).digest('hex');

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
 * Ce qui tient le mode admin fermé : pas de mot de passe admin, ou l'écriture coupée. `null` s'il peut
 * s'ouvrir. (De l'extérieur, la garde des zones répond avant.)
 * @returns {'password' | 'readonly' | null}
 */
export function adminClosedBy() {
	if (!readPassword()) return 'password';
	if (isReadOnly()) return 'readonly';
	return null;
}

/**
 * Un nouveau déverrouillage, après vérification du mot de passe par l'appelant.
 * @param {number} [now]
 */
export function unlock(now = Date.now()) {
	const token = randomBytes(32).toString('base64url');
	store().tokens.set(token, {
		created: now,
		active: now,
		key: digest(readPassword() ?? '')
	});
	return token;
}

/**
 * Combien de temps le déverrouillage tient encore, 0 s'il est tombé. Il tombe avec l'inactivité, l'âge, un nouveau mot de passe ou
 * le mode lecture seule.
 * @param {string | undefined} token
 * @param {number} [now]
 */
export function unlockedFor(token, now = Date.now()) {
	const { tokens } = store();
	const entry = tokens.get(token ?? '');
	if (!token || !entry) return 0;
	const password = readPassword();
	const left = Math.min(entry.active + IDLE_MS, entry.created + MAX_MS) - now;
	if (password && !isReadOnly() && entry.key === digest(password) && left > 0) return left;
	tokens.delete(token);
	return 0;
}

/** @param {string | undefined} token @param {number} [now] */
export const isUnlocked = (token, now) => unlockedFor(token, now) > 0;

/**
 * Ce que la page sait du mode admin. Le lire ne le prolonge pas.
 * @param {string | undefined} token
 * @returns {{ closedBy: 'password' | 'readonly' | null, unlocked: boolean, leftMs: number, idleMinutes: number }}
 */
export function adminState(token) {
	const leftMs = unlockedFor(token);
	return { closedBy: adminClosedBy(), unlocked: leftMs > 0, leftMs, idleMinutes: IDLE_MS / 60000 };
}

/**
 * Une frappe dans le shell ou une action : l'inactivité repart de zéro.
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
