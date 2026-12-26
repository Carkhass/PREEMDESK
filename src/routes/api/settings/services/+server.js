import { t } from '#lib/i18n/t.js';
import { error, json } from '@sveltejs/kit';
import * as v from 'valibot';
import { requireSession } from '#lib/auth/guard.server.js';
import { getConfig, saveServices } from '#lib/config/load.server.js';
import { ServicesEditSchema } from '#lib/config/schema.js';

/** Réécrit la liste des services. */
export async function POST({ request, url, cookies }) {
	requireSession(request, url, cookies);
	const parsed = v.safeParse(ServicesEditSchema, await request.json().catch(() => null));
	if (!parsed.success) error(400, t('Modification invalide'));
	if (parsed.output.revision !== getConfig().revision) {
		error(409, t('La configuration a changé depuis le chargement de la page'));
	}
	const result = saveServices(parsed.output.groups);
	if (result.errors.length) {
		return json({ ok: false, errors: result.errors, revision: result.revision }, { status: 422 });
	}
	return json({ ok: true, revision: result.revision });
}
