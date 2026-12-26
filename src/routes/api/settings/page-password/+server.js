import { t } from '#lib/i18n/t.js';
import { json } from '@sveltejs/kit';
import { requireSession } from '#lib/auth/guard.server.js';
import { passwordProblem } from '#lib/auth/password.server.js';
import { writeAuthPassword } from '#lib/config/load.server.js';
import { announce } from '#lib/providers/events.server.js';

/**
 * Définit ou change le mot de passe d'accès à la page (stocké en empreinte scrypt dans `.env`).
 * Les sessions de page déjà ouvertes deviennent aussitôt caduques.
 */
export async function POST({ request, url, cookies }) {
	requireSession(request, url, cookies);
	const body = await request.json().catch(() => null);
	const problem = passwordProblem(body?.password);
	if (problem) {
		return json(
			{ ok: false, message: t('Mot de passe de page : {problem}.', { problem }) },
			{ status: 400 }
		);
	}
	const refused = await writeAuthPassword(body.password);
	if (refused) return json({ ok: false, message: refused }, { status: 409 });
	announce('info', t('[preemdesk] mot de passe de page mis à jour'));
	return json({ ok: true });
}

/** Retire le mot de passe de page de `.env` : la page redevient ouverte (hors proxy). */
export async function DELETE({ request, url, cookies }) {
	requireSession(request, url, cookies);
	const refused = await writeAuthPassword(null);
	if (refused) return json({ ok: false, message: refused }, { status: 409 });
	announce('info', t('[preemdesk] mot de passe de page retiré'));
	return json({ ok: true });
}
