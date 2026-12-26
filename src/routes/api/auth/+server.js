import { t } from '#lib/i18n/t.js';
import { error, json } from '@sveltejs/kit';
import { checkOrigin } from '#lib/auth/guard.server.js';
import {
	createThrottle,
	PAGE_COOKIE,
	pageCookieOptions,
	signSession
} from '#lib/auth/session.server.js';
import { checkAuthPassword, readAuthPassword } from '#lib/config/load.server.js';

/** À part de celui des réglages : un essai ici ne bloque pas l'autre porte. */
const throttle = createThrottle();

/** Ouvre l'accès à la page. Sans `PREEMDESK_AUTH_PASSWORD` ni `PREEMDESK_AUTH_PASSWORD_HASH`, rien à ouvrir. */
export async function POST({ request, url, cookies, locals }) {
	// Pas checkWriteRequest : se connecter n'écrit rien dans la config, et doit marcher en lecture seule.
	checkOrigin(request, url);
	if (!(request.headers.get('content-type') ?? '').startsWith('application/json')) {
		error(415, t('JSON attendu'));
	}
	const key = readAuthPassword();
	if (!key) error(403, t('Aucun mot de passe de page défini'));
	const wait = throttle.wait(locals.visitor);
	if (wait) {
		return json(
			{ ok: false, message: t("Trop d'essais : réessaie dans {wait} s.", { wait }) },
			{ status: 429 }
		);
	}
	const body = await request.json().catch(() => null);
	if (!(await checkAuthPassword(body?.password))) {
		throttle.fail(locals.visitor);
		console.warn(
			t('[preemdesk] auth : mot de passe de page refusé ({visitor})', { visitor: locals.visitor })
		);
		return json({ ok: false, message: t('Mot de passe incorrect.') }, { status: 401 });
	}
	throttle.succeed(locals.visitor);
	cookies.set(PAGE_COOKIE, signSession(key, Date.now(), 'page'), pageCookieOptions(url, request));
	return json({ ok: true });
}

/** Ferme l'accès de ce navigateur. */
export function DELETE({ request, url, cookies }) {
	checkOrigin(request, url);
	cookies.delete(PAGE_COOKIE, { path: '/' });
	return json({ ok: true });
}
