import { t } from '#lib/i18n/t.js';
import { error, json } from '@sveltejs/kit';
import * as v from 'valibot';
import { requireSession } from '#lib/auth/guard.server.js';
import { probeUrl } from '#lib/providers/probe.server.js';
import { Http } from '#lib/sources/common.js';

const BodySchema = v.object({ url: Http });

/** Teste la joignabilité HTTP d'une tuile Services sans rien enregistrer. */
export async function POST({ request, url, cookies }) {
	requireSession(request, url, cookies);
	const parsed = v.safeParse(BodySchema, await request.json().catch(() => null));
	if (!parsed.success) error(400, t('Adresse attendue en http:// ou https://'));
	return json(await probeUrl(parsed.output.url.trim()));
}
