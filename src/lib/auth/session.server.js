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
 * Freine les essais de mot de passe, adresse par adresse : un voisin qui se trompe en boucle ne bloque
 * pas les autres. Après `max` échecs, une attente de `blockMs`, doublée à chaque nouvel échec jusqu'à
 * `maxBlockMs`. Une adresse sans échec depuis `forgetMs` repart de zéro. L'adresse est celle du
 * visiteur que retient la zone (`visitorOf`) : un `X-Forwarded-For` n'est cru que d'un proxy connu.
 * @param {{ max?: number, blockMs?: number, maxBlockMs?: number, forgetMs?: number, maxEntries?: number }} [options]
 */
export function createThrottle({
	max = 5,
	blockMs = 60_000,
	maxBlockMs = 3_600_000,
	forgetMs = 86_400_000,
	maxEntries = 1000
} = {}) {
	/** @type {Map<string, { failures: number, until: number, at: number }>} */
	const entries = new Map();
	/** @param {string} key @param {number} now */
	const entryOf = (key, now) => {
		const entry = entries.get(key);
		if (entry && now - entry.at > forgetMs) entries.delete(key);
		return entries.get(key);
	};
	return {
		/**
		 * Secondes à attendre avant le prochain essai, 0 s'il est permis.
		 * @param {string} key @param {number} [now]
		 */
		wait(key, now = Date.now()) {
			return Math.max(0, Math.ceil(((entryOf(key, now)?.until ?? 0) - now) / 1000));
		},
		/** @param {string} key @param {number} [now] */
		fail(key, now = Date.now()) {
			const entry = entryOf(key, now) ?? { failures: 0, until: 0, at: now };
			entry.failures += 1;
			entry.at = now;
			if (entry.failures >= max) {
				entry.until = now + Math.min(maxBlockMs, blockMs * 2 ** (entry.failures - max));
			}
			entries.delete(key);
			entries.set(key, entry);
			// La plus ancienne s'oublie d'abord : la mémoire ne grandit pas avec les adresses.
			if (entries.size > maxEntries) entries.delete(entries.keys().next().value ?? '');
		},
		/** @param {string} key */
		succeed(key) {
			entries.delete(key);
		}
	};
}
