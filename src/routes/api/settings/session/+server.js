import { t } from '#lib/i18n/t.js';
import { error, json } from '@sveltejs/kit';
import { unlockThrottle } from '#lib/auth/admin-mode.server.js';
import { checkWriteRequest } from '#lib/auth/guard.server.js';
import { SESSION_COOKIE, settingsCookieOptions, signSession } from '#lib/auth/session.server.js';
import { checkAdmin, readPassword } from '#lib/config/load.server.js';

/** Ouvre une session admin ; `DELETE /api/admin` la referme. Sans mot de passe admin (premier lancement), rien ne peut s'ouvrir. */
export async function POST({ request, url, cookies, locals }) {
	checkWriteRequest(request, url);
	const password = readPassword();
	if (!password) error(403, t('Aucun mot de passe défini'));
	const throttle = unlockThrottle();
	const wait = throttle.wait(locals.visitor);
	if (wait)
		return json(
			{ ok: false, message: t("Trop d'essais : réessaie dans {wait} s.", { wait }) },
			{ status: 429 }
		);

	const body = await request.json().catch(() => null);
	if (!(await checkAdmin(body?.password))) {
		throttle.fail(locals.visitor);
		return json({ ok: false, message: t('Mot de passe incorrect.') }, { status: 401 });
	}
	throttle.succeed(locals.visitor);
	cookies.set(SESSION_COOKIE, signSession(password), settingsCookieOptions(url, request));
	return json({ ok: true });
}
