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

/** Un mot de passe admin acceptable : 8 caractères au moins, 200 au plus. @param {unknown} password */
export function passwordProblem(password) {
	if (typeof password !== 'string' || password.length < 8) return '8 caractères au moins';
	if (password.length > 200) return '200 caractères au plus';
	return null;
}
