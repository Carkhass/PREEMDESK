import { error, json } from '@sveltejs/kit';
import { checkOrigin, checkWriteRequest } from '#lib/auth/guard.server.js';
import {
	createThrottle,
	SESSION_COOKIE,
	settingsCookieOptions,
	signSession
} from '#lib/auth/session.server.js';
import { checkAdmin, readPassword } from '#lib/config/load.server.js';

const throttle = createThrottle();

/** Ouvre une session admin. Sans mot de passe admin (premier lancement), rien ne peut s'ouvrir. */
export async function POST({ request, url, cookies, locals }) {
	checkWriteRequest(request, url);
	const password = readPassword();
	if (!password) error(403, 'Aucun mot de passe défini');
	const wait = throttle.wait(locals.visitor);
	if (wait)
		return json(
			{ ok: false, message: `Trop d'essais : réessaie dans ${wait} s.` },
			{ status: 429 }
		);

	const body = await request.json().catch(() => null);
	if (!(await checkAdmin(body?.password))) {
		throttle.fail(locals.visitor);
		return json({ ok: false, message: 'Mot de passe incorrect.' }, { status: 401 });
	}
	throttle.succeed(locals.visitor);
	cookies.set(SESSION_COOKIE, signSession(password), settingsCookieOptions(url, request));
	return json({ ok: true });
}

/** Ferme la session. */
export function DELETE({ request, url, cookies }) {
	checkOrigin(request, url);
	cookies.delete(SESSION_COOKIE, { path: '/' });
	return json({ ok: true });
}
