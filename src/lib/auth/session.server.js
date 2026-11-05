import { createHash, createHmac, scryptSync, timingSafeEqual } from 'node:crypto';

/**
 * Session des réglages : un cookie signé, sans rien à stocker côté serveur. La signature dépend du
 * mot de passe, si bien qu'en changer dans `.env` ferme toutes les sessions ouvertes.
 */
export const SESSION_COOKIE = 'preemdesk_session';
export const SESSION_MS = 12 * 60 * 60 * 1000;

/** @type {{ password: string, key: Buffer } | undefined} */
let cachedKey;

/** Coûteuse à calculer : un cookie volé ne permet pas d'essayer des mots de passe à la chaîne. @param {string} password */
function keyOf(password) {
	if (cachedKey?.password !== password) {
		cachedKey = { password, key: scryptSync(password, 'preemdesk-session', 32) };
	}
	return cachedKey.key;
}

/** @param {string} text */
const digest = (text) => createHash('sha256').update(text).digest();

/**
 * Comparaison à durée constante, quelle que soit la longueur.
 * @param {unknown} given
 * @param {string | undefined} expected
 */
export function checkPassword(given, expected) {
	if (!expected || typeof given !== 'string') return false;
	return timingSafeEqual(digest(given), digest(expected));
}

/**
 * @param {string} password
 * @param {number} [now]
 */
export function signSession(password, now = Date.now()) {
	const expires = String(now + SESSION_MS);
	return `${expires}.${createHmac('sha256', keyOf(password)).update(expires).digest('hex')}`;
}

/**
 * @param {string | undefined} cookie
 * @param {string | undefined} password
 * @param {number} [now]
 */
export function verifySession(cookie, password, now = Date.now()) {
	if (!cookie || !password) return false;
	const [expires, mac, ...rest] = cookie.split('.');
	if (!expires || !mac || rest.length || !/^\d+$/.test(expires)) return false;
	if (Number(expires) <= now) return false;
	const expected = createHmac('sha256', keyOf(password)).update(expires).digest();
	const received = Buffer.from(mac, 'hex');
	return received.length === expected.length && timingSafeEqual(received, expected);
}

/**
 * Freine les essais de mot de passe : après `max` échecs, plus aucun essai pendant `blockMs`.
 * Commun à tous les visiteurs : derrière un proxy, l'adresse d'origine n'est pas fiable.
 * @param {{ max?: number, blockMs?: number }} [options]
 */
export function createThrottle({ max = 5, blockMs = 60000 } = {}) {
	let failures = 0;
	let blockedUntil = 0;
	return {
		/** Secondes à attendre avant le prochain essai, 0 s'il est permis. @param {number} [now] */
		wait(now = Date.now()) {
			return Math.max(0, Math.ceil((blockedUntil - now) / 1000));
		},
		/** @param {number} [now] */
		fail(now = Date.now()) {
			failures += 1;
			if (failures >= max) {
				failures = 0;
				blockedUntil = now + blockMs;
			}
		},
		succeed() {
			failures = 0;
			blockedUntil = 0;
		}
	};
}
