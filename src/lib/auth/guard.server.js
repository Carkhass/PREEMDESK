import { t } from '#lib/i18n/t.js';
import { error } from '@sveltejs/kit';
import { canEditConfig, readPassword } from '#lib/config/load.server.js';
import { isTrustedRequest } from '#lib/zones.server.js';
import { ADMIN_COOKIE, isUnlocked, touch } from './admin-mode.server.js';
import { sameOrigin } from './origin.js';
import { SESSION_COOKIE, verifySession } from './session.server.js';

const MAX_BODY_BYTES = 64 * 1024;

/**
 * Seule cette page peut écrire, déverrouiller ou marquer : refuse toute autre origine.
 * @param {Request} request
 * @param {URL} url
 */
export function checkOrigin(request, url) {
	const forwardedHost = isTrustedRequest(request) ? request.headers.get('x-forwarded-host') : null;
	const host = forwardedHost ?? request.headers.get('host') ?? url.host;
	if (!sameOrigin(request.headers.get('origin'), host)) error(403, t('Origine refusée'));
}

/**
 * Vérifie qu'un corps vient bien de cette page : un autre site ne doit pas pouvoir agir depuis
 * le navigateur d'un visiteur. JSON par défaut ; une image se téléverse telle quelle, sans
 * formulaire : son type déclenche lui aussi la vérification préalable du navigateur.
 * @param {Request} request
 * @param {URL} url
 * @param {{ accept?: 'json' | 'image', maxBytes?: number }} [options]
 */
export function checkWriteRequest(
	request,
	url,
	{ accept = 'json', maxBytes = MAX_BODY_BYTES } = {}
) {
	if (!canEditConfig()) error(403, t('Écriture de la configuration désactivée'));
	checkOrigin(request, url);
	const type = request.headers.get('content-type') ?? '';
	if (accept === 'json' && !type.startsWith('application/json')) error(415, t('JSON attendu'));
	if (accept === 'image' && !type.startsWith('image/')) error(415, t('Image attendue'));
	if (Number(request.headers.get('content-length') ?? 0) > maxBytes) {
		error(413, t('Requête trop lourde'));
	}
}

/**
 * Lit un corps sans dépasser la limite, même sans `Content-Length` annoncé.
 * @param {Request} request
 * @param {number} maxBytes
 * @returns {Promise<Uint8Array | null>} `null` au-delà de la limite.
 */
export async function readLimitedBody(request, maxBytes) {
	if (!request.body) return new Uint8Array();
	const reader = request.body.getReader();
	/** @type {Uint8Array[]} */
	const chunks = [];
	let size = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		size += value.length;
		if (size > maxBytes) {
			await reader.cancel().catch(() => {});
			return null;
		}
		chunks.push(value);
	}
	const body = new Uint8Array(size);
	let at = 0;
	for (const chunk of chunks) {
		body.set(chunk, at);
		at += chunk.length;
	}
	return body;
}

/** @param {import('@sveltejs/kit').Cookies} cookies */
export function hasSession(cookies) {
	return verifySession(cookies.get(SESSION_COOKIE), readPassword());
}

/** @param {import('@sveltejs/kit').Cookies} cookies */
export function requireSessionRead(cookies) {
	if (!hasSession(cookies)) error(401, t('Session expirée'));
}

/**
 * @param {Request} request
 * @param {URL} url
 * @param {import('@sveltejs/kit').Cookies} cookies
 * @param {{ maxBytes?: number }} [options]
 */
export function requireSession(request, url, cookies, options) {
	checkWriteRequest(request, url, options);
	if (!hasSession(cookies)) error(401, t('Session expirée'));
}

/** @param {import('@sveltejs/kit').Cookies} cookies */
export function requireAdminRead(cookies) {
	const token = cookies.get(ADMIN_COOKIE);
	if (!token || !isUnlocked(token)) error(401, t('Mode admin fermé'));
	return token;
}

/**
 * @param {Request} request
 * @param {URL} url
 * @param {import('@sveltejs/kit').Cookies} cookies
 * @param {{ maxBytes?: number }} [options]
 */
export function requireAdmin(request, url, cookies, options) {
	checkWriteRequest(request, url, options);
	const token = cookies.get(ADMIN_COOKIE);
	if (!token || !touch(token)) error(401, t('Mode admin fermé'));
	return token;
}
