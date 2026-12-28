import { t } from '#lib/i18n/t.js';
import { error, json } from '@sveltejs/kit';
import { requireAdmin, requireAdminRead } from '#lib/auth/guard.server.js';
import { eraseJournal, readJournal, withOutcomes } from '#lib/assistant/journal.server.js';

/**
 * Le journal de l'assistant, lisible et effaçable depuis le chat : du réseau local (hooks.server.js), en
 * mode admin.
 */

export function GET({ cookies }) {
	requireAdminRead(cookies);
	return json(withOutcomes(readJournal()));
}

/** Efface une ligne (`id`), ou tout le journal (`all: true`), jamais sur un corps illisible. */
export async function DELETE({ request, url, cookies }) {
	requireAdmin(request, url, cookies);
	const body = await request.json().catch(() => null);
	const id = typeof body?.id === 'string' ? body.id : null;
	if (id === null && body?.all !== true) error(400, t('Ligne ou journal à effacer'));
	if (!eraseJournal(id))
		error(500, t('Rien n’est effacé : le journal ne s’écrit pas sur le disque.'));
	return new Response(null, { status: 204 });
}
