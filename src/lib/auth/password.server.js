import { t } from '#lib/i18n/t.js';
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

/**
 * Le mot de passe admin gardé en empreinte (`PREEMDESK_PASSWORD_HASH` dans `.env`) : un `.env` volé ne
 * le révèle pas. scrypt, fourni par Node : lent exprès (une cinquantaine de millisecondes), et gourmand
 * en mémoire, contre les essais à la chaîne. Le format tient sur une ligne de `.env` sans guillemets ni
 * `$` (que docker compose lirait comme une variable) : `scrypt:N:r:p:sel:empreinte`, en base64url.
 */
const COST = { N: 16384, r: 8, p: 1 };
const KEY_LENGTH = 32;
/** Au-delà, la mémoire demandée par un N exagéré dans un fichier trafiqué serait refusée. */
const MAX_MEM = 64 * 1024 * 1024;
const FORMAT = /^scrypt:(\d+):(\d+):(\d+):([\w-]{16,}):([\w-]{40,})$/;

/**
 * @param {string} password
 * @param {Buffer} salt
 * @param {{ N: number, r: number, p: number }} cost
 * @returns {Promise<Buffer>}
 */
const derive = (password, salt, cost) =>
	new Promise((resolve, reject) =>
		scrypt(password, salt, KEY_LENGTH, { ...cost, maxmem: MAX_MEM }, (error, key) =>
			error ? reject(error) : resolve(key)
		)
	);

/** Une empreinte au bon format. @param {unknown} text */
export const isHash = (text) => typeof text === 'string' && FORMAT.test(text);

/** @param {string} password */
export async function hashPassword(password) {
	const salt = randomBytes(16);
	const key = await derive(password, salt, COST);
	return `scrypt:${COST.N}:${COST.r}:${COST.p}:${salt.toString('base64url')}:${key.toString('base64url')}`;
}

/**
 * Le mot de passe correspond-il à l'empreinte ? Faux pour une empreinte illisible.
 * @param {unknown} password
 * @param {string} hash
 */
export async function verifyHash(password, hash) {
	const match = FORMAT.exec(hash);
	if (!match || typeof password !== 'string' || password.length > 1024) return false;
	const [, N, r, p, salt, expected] = match;
	const wanted = Buffer.from(expected, 'base64url');
	try {
		const key = await derive(password, Buffer.from(salt, 'base64url'), {
			N: Number(N),
			r: Number(r),
			p: Number(p)
		});
		return key.length === wanted.length && timingSafeEqual(key, wanted);
	} catch {
		return false;
	}
}

/**
 * Cache en mémoire des empreintes scrypt dérivées pour les anciens mots de passe en clair :
 * même sans `_HASH`, chaque essai de connexion paie le coût CPU/mémoire de scrypt.
 * @type {Map<string, Promise<string>>}
 */
const PLAIN_CACHE = new Map();
const MAX_PLAIN_CACHE = 8;

/**
 * Compare un mot de passe donné à un mot de passe en clair en passant par scrypt (défense en profondeur).
 * @param {unknown} given
 * @param {string} expected
 */
export async function verifyPlain(given, expected) {
	if (typeof given !== 'string' || typeof expected !== 'string' || !expected) return false;
	let promise = PLAIN_CACHE.get(expected);
	if (!promise) {
		if (PLAIN_CACHE.size >= MAX_PLAIN_CACHE) PLAIN_CACHE.clear();
		promise = hashPassword(expected);
		PLAIN_CACHE.set(expected, promise);
	}
	return verifyHash(given, await promise);
}

/** Un mot de passe admin acceptable : 8 caractères au moins, 200 au plus. @param {unknown} password */
export function passwordProblem(password) {
	if (typeof password !== 'string' || password.length < 8) return t('8 caractères au moins');
	if (password.length > 200) return t('200 caractères au plus');
	return null;
}
