import { json } from '@sveltejs/kit';
import { requireSession } from '#lib/auth/guard.server.js';
import { pruneUnusedEnv } from '#lib/config/load.server.js';
import { announce } from '#lib/providers/events.server.js';

/**
 * Retire de `.env` les variables qui ne sont plus référencées dans `preemdesk.yaml`
 * (hors variables internes `PREEMDESK_*`).
 */
export function DELETE({ request, url, cookies }) {
	requireSession(request, url, cookies);
	const { removed, error } = pruneUnusedEnv();
	if (error) return json({ ok: false, message: error }, { status: 409 });
	if (removed.length) {
		announce('info', `[réglages] ${removed.length} variable(s) inutilisée(s) retirée(s) de .env`);
	}
	return json({ ok: true, removed });
}
