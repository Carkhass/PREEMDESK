import { createHash, createHmac, scryptSync, timingSafeEqual } from 'node:crypto';
import { isTrustedRequest } from '#lib/zones.server.js';

/**
 * Sessions : un cookie signé, sans rien à stocker côté serveur. La signature dépend du mot de passe,
 * si bien qu'en changer ferme toutes les sessions ouvertes. Deux usages, chacun son cookie, sa durée
 * et sa signature : les réglages (`settings`) et l'accès à la page (`page`) ; un cookie de l'un ne
 * vaut jamais pour l'autre, même avec le même mot de passe.
 */
export const SESSION_COOKIE = 'preemdesk_session';
export const SESSION_MS = 12 * 60 * 60 * 1000;
/** L'accès à la page : un tableau de bord se consulte tous les jours, la session se prolonge à chaque visite. */
export const PAGE_COOKIE = 'preemdesk_auth';
export const PAGE_SESSION_MS = 30 * 24 * 60 * 60 * 1000;

/** @typedef {'settings' | 'page'} SessionKind */

/** @param {SessionKind} kind */
const durationOf = (kind) => (kind === 'page' ? PAGE_SESSION_MS : SESSION_MS);

/**
 * Une clé par mot de passe : coûteuse à calculer (un cookie volé ne permet pas d'essayer des mots de
 * passe à la chaîne), donc gardée, pour ne pas la recalculer à chaque requête.
 * @type {Map<string, Buffer>}
 */
const keys = new Map();

/** @param {string} password */
function keyOf(password) {
	let key = keys.get(password);
	if (!key) {
		key = scryptSync(password, 'preemdesk-session', 32);
		// Quelques mots de passe au plus (page, réglages, et l'ancien après un changement).
		if (keys.size >= 4) keys.delete(keys.keys().next().value ?? '');
		keys.set(password, key);
	}
	return key;
}

/**
 * @param {string} password
 * @param {SessionKind} kind
 * @param {string} expires
 */
const macOf = (password, kind, expires) =>
	createHmac('sha256', keyOf(password))
		.update(kind === 'settings' ? expires : `${kind}:${expires}`)
		.digest();

/** @param {string} text */
const digest = (text) => createHash('sha256').update(text).digest();

/**
 * Comparaison à durée constante, quelle que soit la longueur.
 * @param {unknown} given
 * @param {string | undefined} expected
 */
export function checkPassword(given, expected) {
	if (!expected || typeof given !== 'string' || given.length > 1024) return false;
	return timingSafeEqual(digest(given), digest(expected));
}

/**
 * @param {string} password
 * @param {number} [now]
 * @param {SessionKind} [kind]
 */
export function signSession(password, now = Date.now(), kind = 'settings') {
	const expires = String(now + durationOf(kind));
	return `${expires}.${macOf(password, kind, expires).toString('hex')}`;
}

/**
 * @param {string | undefined} cookie
 * @param {string | undefined} password
 * @param {number} [now]
 * @param {SessionKind} [kind]
 */
export function verifySession(cookie, password, now = Date.now(), kind = 'settings') {
	if (!cookie || !password) return false;
	const [expires, mac, ...rest] = cookie.split('.');
	if (!expires || !mac || rest.length || !/^\d+$/.test(expires)) return false;
	if (Number(expires) <= now) return false;
	const expected = macOf(password, kind, expires);
	const received = Buffer.from(mac, 'hex');
	return received.length === expected.length && timingSafeEqual(received, expected);
}

/**
 * Une session d'accès à prolonger : valide, et ouverte (ou prolongée) il y a plus d'un jour. Sans
 * ce délai, chaque requête réécrirait le cookie.
 * @param {string | undefined} cookie
 * @param {number} [now]
 */
export function pageSessionAging(cookie, now = Date.now()) {
	const expires = Number(String(cookie ?? '').split('.')[0]);
	return Number.isFinite(expires) && expires - PAGE_SESSION_MS < now - 24 * 60 * 60 * 1000;
}

/**
 * La requête du navigateur arrive-t-elle en HTTPS ? En accès LAN direct (`http://192.168.x.x:3000`)
 * alors que `ORIGIN=https://…` est posé pour un reverse proxy, `adapter-node` construit `url` depuis
 * `ORIGIN` (`https:`). L'en-tête `Origin` (ou `Referer`) reflète le protocole réel du navigateur :
 * un cookie `Secure` envoyé sur du HTTP clair est jeté silencieusement par le navigateur.
 * @param {URL} url
 * @param {Request} request
 */
export function isHttpsRequest(url, request) {
	const forwarded = isTrustedRequest(request) ? request.headers.get('x-forwarded-proto') : null;
	if (forwarded) return forwarded.split(',')[0].trim().toLowerCase() === 'https';
	const clientUrl = request.headers.get('origin') ?? request.headers.get('referer');
	if (clientUrl) {
		try {
			const proto = new URL(clientUrl).protocol;
			if (proto === 'http:' || proto === 'https:') return proto === 'https:';
		} catch {
			// En-tête illisible : on retombe sur url.protocol.
		}
	}
	return url.protocol === 'https:';
}

/**
 * Les options du cookie admin (réglages). `strict` : il ne part jamais d'un autre site. Sur le réseau
 * local en http, un cookie `secure` ne reviendrait jamais.
 * @param {URL} url
 * @param {Request} request
 */
export function settingsCookieOptions(url, request) {
	return {
		path: '/',
		httpOnly: true,
		sameSite: /** @type {const} */ ('strict'),
		secure: isHttpsRequest(url, request),
		maxAge: SESSION_MS / 1000
	};
}

/**
 * Les options du cookie d'accès. `lax` : on revient sur la page depuis un lien (un favori, Cloudflare
 * Access) sans se reconnecter. Sur le réseau local en http, un cookie `secure` ne reviendrait jamais.
 * @param {URL} url
 * @param {Request} request
 */
export function pageCookieOptions(url, request) {
	return {
		path: '/',
		httpOnly: true,
		sameSite: /** @type {const} */ ('lax'),
		secure: isHttpsRequest(url, request),
		maxAge: PAGE_SESSION_MS / 1000
	};
}

/**
 * Freine les essais de mot de passe, adresse par adresse : un voisin qui se trompe en boucle ne bloque
 * pas les autres. Après `max` échecs, une attente de `blockMs`, doublée à chaque nouvel échec jusqu'à
 * `maxBlockMs`. Une adresse sans échec depuis `forgetMs` repart de zéro. En défense en profondeur contre
 * la rotation d'adresses, une fenêtre glissante globale (`globalMax` échecs sur `globalWindowMs`) borne
 * le débit total du point d'entrée sans créer de verrouillage durable.
 * @param {{ max?: number, blockMs?: number, maxBlockMs?: number, forgetMs?: number, maxEntries?: number, globalMax?: number, globalWindowMs?: number }} [options]
 */
export function createThrottle({
	max = 5,
	blockMs = 60_000,
	maxBlockMs = 3_600_000,
	forgetMs = 86_400_000,
	maxEntries = 1000,
	globalMax = 20,
	globalWindowMs = 60_000
} = {}) {
	/** @type {Map<string, { failures: number, until: number, at: number }>} */
	const entries = new Map();
	/** Horodatages des derniers échecs tous visiteurs confondus, pour le plafond sur fenêtre glissante. @type {number[]} */
	const recent = [];
	/** @param {number} now */
	const pruneGlobal = (now) => {
		const cutoff = now - globalWindowMs;
		while (recent.length && recent[0] <= cutoff) recent.shift();
	};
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
			const ownWait = Math.max(0, Math.ceil(((entryOf(key, now)?.until ?? 0) - now) / 1000));
			if (!globalMax || !globalWindowMs) return ownWait;
			pruneGlobal(now);
			const globalWait =
				recent.length >= globalMax
					? Math.max(0, Math.ceil((recent[0] + globalWindowMs - now) / 1000))
					: 0;
			return Math.max(ownWait, globalWait);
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
			if (globalMax && globalWindowMs) {
				pruneGlobal(now);
				recent.push(now);
				if (recent.length > globalMax) recent.splice(0, recent.length - globalMax);
			}
		},
		/** @param {string} key */
		succeed(key) {
			entries.delete(key);
		}
	};
}
