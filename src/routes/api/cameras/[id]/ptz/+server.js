import { t } from '#lib/i18n/t.js';
import { error, json } from '@sveltejs/kit';
import { checkWriteRequest } from '#lib/auth/guard.server.js';
import { canEditConfig } from '#lib/config/load.server.js';
import { cameraPtz, cameraPtzInfo } from '#lib/providers/index.server.js';

/**
 * Le PTZ d'une caméra : ce qu'elle sait faire et ses positions (GET), un ordre (POST). Une action, donc
 * fermée par défaut : la coche « Piloter les caméras » de la source Frigate, le réseau local, et pas de
 * `PREEMDESK_READONLY`.
 * @type {import('./$types').RequestHandler}
 */
export async function GET({ params, locals }) {
	if (locals.zone !== 'lan' || !canEditConfig()) return json({ ptz: null });
	return json({ ptz: await cameraPtzInfo(params.id).catch(() => null) });
}

/** @type {import('./$types').RequestHandler} */
export async function POST({ params, request, url, locals }) {
	checkWriteRequest(request, url);
	if (locals.zone !== 'lan') error(403, t('Du réseau local seulement'));
	const body = await request.json().catch(() => null);
	const command = typeof body?.command === 'string' ? body.command.slice(0, 80) : '';
	const sent = await cameraPtz(params.id, command).catch(() => null);
	if (sent === null) error(502, t('Frigate injoignable'));
	if (!sent) error(403, t('Commande refusée'));
	return json({ ok: true });
}
