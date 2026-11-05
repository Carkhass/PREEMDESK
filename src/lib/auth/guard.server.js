import { error } from '@sveltejs/kit';
import { canEditConfig, readPassword } from '#lib/config/load.server.js';
import { SESSION_COOKIE, verifySession } from './session.server.js';

const MAX_BODY_BYTES = 64 * 1024;

/**
 * Vérifie qu'un corps JSON vient bien de cette page : un autre site ne doit pas pouvoir agir depuis
 * le navigateur d'un visiteur.
 * @param {Request} request
 * @param {URL} url
 */
export function checkWriteRequest(request, url) {
	if (!canEditConfig()) error(403, 'Écriture de la configuration désactivée');
	const origin = request.headers.get('origin');
	const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? url.host;
	if (!origin || new URL(origin).host !== host) error(403, 'Origine refusée');
	if (!request.headers.get('content-type')?.startsWith('application/json')) {
		error(415, 'JSON attendu');
	}
	if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) {
		error(413, 'Requête trop lourde');
	}
}

/** @param {import('@sveltejs/kit').Cookies} cookies */
export function hasSession(cookies) {
	return verifySession(cookies.get(SESSION_COOKIE), readPassword());
}

/**
 * @param {Request} request
 * @param {URL} url
 * @param {import('@sveltejs/kit').Cookies} cookies
 */
export function requireSession(request, url, cookies) {
	checkWriteRequest(request, url);
	if (!hasSession(cookies)) error(401, 'Session expirée');
}
