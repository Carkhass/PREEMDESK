import { error, json } from '@sveltejs/kit';
import { checkWriteRequest } from '#lib/auth/guard.server.js';
import {
	checkPassword,
	createThrottle,
	SESSION_COOKIE,
	SESSION_MS,
	signSession
} from '#lib/auth/session.server.js';
import { readPassword } from '#lib/config/load.server.js';

const throttle = createThrottle();

/**
 * @param {URL} url
 * @param {Request} request
 */
function cookieOptions(url, request) {
	const forwarded = request.headers.get('x-forwarded-proto');
	return {
		path: '/',
		httpOnly: true,
		sameSite: /** @type {const} */ ('strict'),
		// Sur le LAN en http, un cookie `secure` ne reviendrait jamais.
		secure: (forwarded ?? url.protocol.replace(':', '')) === 'https',
		maxAge: SESSION_MS / 1000
	};
}

/** Ouvre une session. Sans mot de passe dans `.env`, rien ne peut s'ouvrir. */
export async function POST({ request, url, cookies }) {
	checkWriteRequest(request, url);
	const password = readPassword();
	if (!password) error(403, 'Aucun mot de passe défini');
	const wait = throttle.wait();
	if (wait)
		return json(
			{ ok: false, message: `Trop d'essais : réessaie dans ${wait} s.` },
			{ status: 429 }
		);

	const body = await request.json().catch(() => null);
	if (!checkPassword(body?.password, password)) {
		throttle.fail();
		return json({ ok: false, message: 'Mot de passe incorrect.' }, { status: 401 });
	}
	throttle.succeed();
	cookies.set(SESSION_COOKIE, signSession(password), cookieOptions(url, request));
	return json({ ok: true });
}

/** Ferme la session. */
export function DELETE({ request, url, cookies }) {
	const origin = request.headers.get('origin');
	const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? url.host;
	if (!origin || new URL(origin).host !== host) error(403, 'Origine refusée');
	cookies.delete(SESSION_COOKIE, { path: '/' });
	return json({ ok: true });
}
