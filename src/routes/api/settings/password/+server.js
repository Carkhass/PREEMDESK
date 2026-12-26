import { t } from '#lib/i18n/t.js';
import { json } from '@sveltejs/kit';
import { unlockThrottle } from '#lib/auth/admin-mode.server.js';
import { requireSession } from '#lib/auth/guard.server.js';
import { passwordProblem } from '#lib/auth/password.server.js';
import { SESSION_COOKIE, settingsCookieOptions, signSession } from '#lib/auth/session.server.js';
import { checkAdmin, readPassword, writeAdminPassword } from '#lib/config/load.server.js';
import { announce } from '#lib/providers/events.server.js';
import { closeShells } from '#lib/terminal/socket.server.js';

/**
 * Change le mot de passe admin : l'ancien d'abord, même session ouverte. Les autres sessions se
 * ferment (leur signature dépend du mot de passe) ; celle-ci reçoit un nouveau cookie.
 */
export async function POST({ request, url, cookies, locals }) {
	requireSession(request, url, cookies);
	const throttle = unlockThrottle();
	const wait = throttle.wait(locals.visitor);
	if (wait) {
		return json(
			{ ok: false, message: t("Trop d'essais : réessaie dans {wait} s.", { wait }) },
			{ status: 429 }
		);
	}
	const body = await request.json().catch(() => null);
	if (!(await checkAdmin(body?.current))) {
		throttle.fail(locals.visitor);
		return json(
			{ ok: false, field: 'current', message: t('Mot de passe actuel incorrect.') },
			{ status: 401 }
		);
	}
	throttle.succeed(locals.visitor);
	const problem = passwordProblem(body?.next);
	if (problem)
		return json(
			{ ok: false, field: 'next', message: t('Nouveau mot de passe : {problem}.', { problem }) },
			{ status: 400 }
		);
	const refused = await writeAdminPassword(body.next);
	if (refused) return json({ ok: false, message: refused }, { status: 409 });
	closeShells();
	announce('info', t('[preemdesk] mot de passe admin changé'));
	cookies.set(
		SESSION_COOKIE,
		signSession(readPassword() ?? ''),
		settingsCookieOptions(url, request)
	);
	return json({ ok: true });
}
