import { error, json } from '@sveltejs/kit';
import {
	ADMIN_COOKIE,
	MAX_MS,
	adminClosedBy,
	adminState,
	isUnlocked,
	lock,
	unlock,
	unlockThrottle
} from '#lib/auth/admin-mode.server.js';
import { checkOrigin } from '#lib/auth/guard.server.js';
import {
	SESSION_COOKIE,
	isHttpsRequest,
	settingsCookieOptions,
	signSession
} from '#lib/auth/session.server.js';
import { checkAdmin, readPassword } from '#lib/config/load.server.js';
import { t } from '#lib/i18n/t.js';
import { announce } from '#lib/providers/events.server.js';
import { closeShells } from '#lib/terminal/socket.server.js';

/**
 * Le mode admin de ce navigateur. GET : son état. POST : l'ouvrir, avec le mot de passe admin, et la
 * session des réglages avec lui (même mot de passe : l'assistant et les journaux suivent). DELETE : LOCK,
 * qui referme tout, shells compris.
 */

/** @type {import('./$types').RequestHandler} */
export function GET({ cookies }) {
	return json(adminState(cookies.get(ADMIN_COOKIE)));
}

/** @type {import('./$types').RequestHandler} */
export async function POST({ request, url, cookies, locals }) {
	checkOrigin(request, url);
	if (!(request.headers.get('content-type') ?? '').startsWith('application/json')) {
		error(415, t('JSON attendu'));
	}
	if (Number(request.headers.get('content-length') ?? 0) > 4096) {
		error(413, t('Requête trop lourde'));
	}
	const password = readPassword();
	if (!password || adminClosedBy()) error(403, t('Mode admin indisponible'));
	const throttle = unlockThrottle();
	const wait = throttle.wait(locals.visitor);
	if (wait) {
		return json(
			{ ok: false, message: t("Trop d'essais : réessaie dans {wait} s.", { wait }) },
			{ status: 429 }
		);
	}
	const body = await request.json().catch(() => null);
	if (!(await checkAdmin(body?.password))) {
		throttle.fail(locals.visitor);
		announce('alert', t('log.admin.refused'));
		return json({ ok: false, message: t('Mot de passe incorrect.') }, { status: 401 });
	}
	throttle.succeed(locals.visitor);
	lock(cookies.get(ADMIN_COOKIE));
	const token = unlock();
	cookies.set(ADMIN_COOKIE, token, {
		path: '/',
		httpOnly: true,
		sameSite: 'strict',
		// Sur le LAN en http, un cookie `secure` ne reviendrait jamais.
		secure: isHttpsRequest(url, request),
		maxAge: MAX_MS / 1000
	});
	cookies.set(SESSION_COOKIE, signSession(password), settingsCookieOptions(url, request));
	announce('info', t('log.admin.opened'));
	return json({ ok: true, ...adminState(token) });
}

/** @type {import('./$types').RequestHandler} */
export function DELETE({ request, url, cookies }) {
	checkOrigin(request, url);
	const token = cookies.get(ADMIN_COOKIE);
	if (token) {
		if (isUnlocked(token)) announce('muted', t('log.admin.closed'));
		closeShells(token);
		lock(token);
	}
	cookies.delete(ADMIN_COOKIE, { path: '/' });
	cookies.delete(SESSION_COOKIE, { path: '/' });
	return json({ ok: true, ...adminState(undefined) });
}
