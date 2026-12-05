import { error, json } from '@sveltejs/kit';
import { hasSession, requireSession } from '#lib/auth/guard.server.js';
import { eraseJournal, readJournal, withOutcomes } from '#lib/assistant/journal.server.js';

/**
 * Le journal de l'assistant, lisible et effaçable depuis le chat : du réseau local (hooks.server.js), avec la
 * session admin.
 */

export function GET({ cookies }) {
	if (!hasSession(cookies)) error(401, 'Session admin requise');
	return json(withOutcomes(readJournal()));
}

/** Efface une ligne (`id`), ou tout le journal (`all: true`), jamais sur un corps illisible. */
export async function DELETE({ request, url, cookies }) {
	requireSession(request, url, cookies);
	const body = await request.json().catch(() => null);
	if (typeof body?.id === 'string') eraseJournal(body.id);
	else if (body?.all === true) eraseJournal(null);
	else error(400, 'Ligne ou journal à effacer');
	return new Response(null, { status: 204 });
}
