import { t } from '#lib/i18n/t.js';
import { error, json } from '@sveltejs/kit';
import { hasSession } from '#lib/auth/guard.server.js';
import { readPassword } from '#lib/config/load.server.js';
import { readBlackbox } from '#lib/history/uptime.server.js';

/**
 * Une capture de la boîte noire. Du réseau local, les faits ; les journaux demandent une session admin.
 */
export function GET({ params, cookies }) {
	const box = readBlackbox(params.id, !hasSession(cookies));
	if (!box) error(404, t('Capture introuvable'));
	return json(
		{ ...box, unlockable: !!readPassword() },
		{ headers: { 'Cache-Control': 'no-store' } }
	);
}
