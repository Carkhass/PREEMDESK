import { t } from '#lib/i18n/t.js';
import { error as refuse, json } from '@sveltejs/kit';
import { requireSession } from '#lib/auth/guard.server.js';
import { pruneUnusedEnv } from '#lib/config/load.server.js';
import { announce } from '#lib/providers/events.server.js';

/**
 * Retire de `.env` les variables qui ne sont plus référencées dans `preemdesk.yaml`
 * (hors variables internes `PREEMDESK_*`), parmi `names`, la liste que la page a montrée.
 */
export async function DELETE({ request, url, cookies }) {
	requireSession(request, url, cookies);
	const body = await request.json().catch(() => null);
	const names = body?.names;
	if (!Array.isArray(names) || !names.every((name) => typeof name === 'string')) {
		refuse(400, t('Liste de variables attendue'));
	}
	const { removed, error } = pruneUnusedEnv(names);
	if (error) return json({ ok: false, message: error }, { status: 409 });
	if (removed.length) {
		announce(
			'info',
			t('[réglages] {length} variable(s) inutilisée(s) retirée(s) de .env', {
				length: removed.length
			})
		);
	}
	return json({ ok: true, removed });
}
