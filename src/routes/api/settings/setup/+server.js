import { error, json } from '@sveltejs/kit';
import { checkWriteRequest } from '#lib/auth/guard.server.js';
import { passwordProblem } from '#lib/auth/password.server.js';
import { SESSION_COOKIE, settingsCookieOptions, signSession } from '#lib/auth/session.server.js';
import {
	checkSetupCode,
	needsSetup,
	setupThrottle,
	spendSetupCode
} from '#lib/auth/setup.server.js';
import { readPassword, writeAdminPassword } from '#lib/config/load.server.js';
import { announce } from '#lib/providers/events.server.js';

/**
 * Premier lancement : crée le mot de passe admin, avec le code des journaux. Du réseau local
 * seulement (la garde des zones ferme `/api/settings` de l'extérieur), et plus du tout une fois un
 * mot de passe en place. La session s'ouvre dans la foulée.
 */
export async function POST({ request, url, cookies, locals }) {
	checkWriteRequest(request, url);
	if (!needsSetup()) error(409, 'Un mot de passe admin existe déjà');
	const throttle = setupThrottle();
	const wait = throttle.wait(locals.visitor);
	if (wait) {
		return json(
			{ ok: false, message: `Trop d'essais : réessaie dans ${wait} s.` },
			{ status: 429 }
		);
	}
	const body = await request.json().catch(() => null);
	if (!checkSetupCode(body?.code)) {
		throttle.fail(locals.visitor);
		return json(
			{
				ok: false,
				field: 'code',
				message: 'Code incorrect : recopie celui du journal du conteneur.'
			},
			{ status: 401 }
		);
	}
	const problem = passwordProblem(body?.password);
	if (problem)
		return json(
			{ ok: false, field: 'password', message: `Mot de passe : ${problem}.` },
			{ status: 400 }
		);
	const refused = await writeAdminPassword(body.password);
	if (refused) return json({ ok: false, message: refused }, { status: 409 });
	throttle.succeed(locals.visitor);
	spendSetupCode();
	announce('info', '[preemdesk] mot de passe admin créé');
	cookies.set(
		SESSION_COOKIE,
		signSession(readPassword() ?? ''),
		settingsCookieOptions(url, request)
	);
	return json({ ok: true });
}
