import { t } from '#lib/i18n/t.js';
import { error, json } from '@sveltejs/kit';
import { checkOrigin } from '#lib/auth/guard.server.js';
import { canEditConfig } from '#lib/config/load.server.js';
import { MAX_MUTE_MS } from '#lib/providers/mute.js';
import { changeMute } from '#lib/providers/mute.server.js';

/**
 * Met une alerte (`id`), ou toutes (`*`), en sourdine jusqu'à `until` (millisecondes), ou la lève
 * (`until: null`). Du réseau local seulement (hooks.server.js), et pas en lecture seule.
 */
export async function POST({ request, url }) {
	checkOrigin(request, url);
	if (!canEditConfig()) error(403, t('Preemdesk est en lecture seule'));
	const { id, until } = await request.json().catch(() => ({}));
	if (typeof id !== 'string' || !id || id.length > 200) error(400, t('Alerte inconnue'));
	const now = Date.now();
	if (until !== null && !(Number.isFinite(until) && until > now && until <= now + MAX_MUTE_MS)) {
		error(400, t('Une sourdine dure une semaine au plus'));
	}
	const saved = changeMute(id, until);
	return json({ ok: true, saved });
}
