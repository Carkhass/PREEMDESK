import { t } from '#lib/i18n/t.js';
import { json } from '@sveltejs/kit';
import {
	activeWebhookAlerts,
	clearWebhookAlerts,
	receiveWebhookEvent,
	verifyEventsToken
} from '#lib/events/webhook.server.js';
import { syncAlertTick } from '#lib/history/uptime.server.js';
import { invalidateWidget } from '#lib/providers/index.server.js';

const MAX_BODY_BYTES = 16 * 1024;

/**
 * Réception d'un événement entrant (`Watchtower`, `Restic`, `Home Assistant`, script cron…).
 * Authentifié par son jeton Bearer dédié (`PREEMDESK_EVENTS_TOKEN_HASH`).
 */
export async function POST({ request }) {
	const auth = verifyEventsToken(request);
	if (!auth.ok) return json({ ok: false, message: auth.message }, { status: auth.status });

	const len = Number(request.headers.get('content-length') ?? 0);
	if (len > MAX_BODY_BYTES) {
		return json({ ok: false, message: t('Corps trop volumineux (16 Ko max).') }, { status: 413 });
	}
	const text = await request.text().catch(() => '');
	if (Buffer.byteLength(text, 'utf8') > MAX_BODY_BYTES) {
		return json({ ok: false, message: t('Corps trop volumineux (16 Ko max).') }, { status: 413 });
	}
	let body;
	try {
		body = JSON.parse(text);
	} catch {
		return json({ ok: false, message: t('JSON invalide.') }, { status: 400 });
	}

	const outcome = receiveWebhookEvent(body);
	if (!outcome.ok) return json({ ok: false, message: outcome.message }, { status: 400 });

	invalidateWidget('alerts');
	if (outcome.blackbox && outcome.alert) {
		void syncAlertTick().catch(() => {});
	}

	return json(
		{
			ok: true,
			resolved: outcome.resolved,
			alert: outcome.alert,
			active: outcome.totalActive
		},
		{ status: 202 }
	);
}

/** Liste les alertes webhook encore actives. */
export function GET({ request }) {
	const auth = verifyEventsToken(request);
	if (!auth.ok) return json({ ok: false, message: auth.message }, { status: auth.status });
	return json({ ok: true, alerts: activeWebhookAlerts() });
}

/** Acquitte une alerte (`?key=...`) ou toutes. */
export function DELETE({ request, url }) {
	const auth = verifyEventsToken(request);
	if (!auth.ok) return json({ ok: false, message: auth.message }, { status: auth.status });
	const key = url.searchParams.get('key') ?? undefined;
	const cleared = clearWebhookAlerts(key);
	if (cleared > 0) invalidateWidget('alerts');
	return json({ ok: true, cleared });
}
