import { t } from '#lib/i18n/t.js';
import { json } from '@sveltejs/kit';
import { requireSession } from '#lib/auth/guard.server.js';
import { writeEventsHash } from '#lib/config/load.server.js';
import { eventsTokenHash, newEventsToken } from '#lib/events/webhook.server.js';
import { announce } from '#lib/providers/events.server.js';

/**
 * Le jeton du webhook d'événements (`/api/events`) : créé une fois (il remplace l'ancien),
 * seule son empreinte SHA-256 reste dans `.env`.
 */
export function POST({ request, url, cookies }) {
	requireSession(request, url, cookies);
	const token = newEventsToken();
	const refused = writeEventsHash(eventsTokenHash(token));
	if (refused) return json({ ok: false, message: refused }, { status: 409 });
	announce('info', t('[webhook] jeton d’événements créé'));
	return json({ ok: true, token });
}

/** Retire le jeton : `/api/events` se ferme. */
export function DELETE({ request, url, cookies }) {
	requireSession(request, url, cookies);
	const refused = writeEventsHash(null);
	if (refused) return json({ ok: false, message: refused }, { status: 409 });
	announce('info', t('[webhook] jeton d’événements retiré'));
	return json({ ok: true });
}
