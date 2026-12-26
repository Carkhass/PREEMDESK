import { t } from '#lib/i18n/t.js';
import { error, json } from '@sveltejs/kit';
import * as v from 'valibot';
import { checkWriteRequest } from '#lib/auth/guard.server.js';
import { EditsSchema } from '#lib/config/schema.js';
import { getConfig, saveEdits } from '#lib/config/load.server.js';
import { EditRefused } from '#lib/config/write.js';

/**
 * Écrit dans le YAML la disposition, les sources d'une carte, l'apparence, l'ordre des services, les nœuds non surveillés ou éteints, ou les gravités. Le schéma écarte tout autre champ :
 * cette route ne peut ni lire ni changer une source ou une clé.
 */
export async function POST({ request, url }) {
	checkWriteRequest(request, url);

	const body = await request.json().catch(() => null);
	const parsed = v.safeParse(EditsSchema, body);
	if (!parsed.success) {
		error(400, t('Modifications invalides ({path})', { path: v.getDotPath(parsed.issues[0]) ?? t('requête') }));
	}

	const { revision, ...edits } = parsed.output;
	if (revision !== getConfig().revision) {
		error(409, t('La configuration a changé depuis le chargement de la page'));
	}

	let result;
	try {
		result = saveEdits(edits);
	} catch (problem) {
		if (problem instanceof EditRefused) return json({ ok: false, message: problem.message }, { status: 409 });
		throw problem;
	}
	if (result.errors.length) {
		return json({ ok: false, errors: result.errors }, { status: 422 });
	}
	return json({ ok: true, revision: result.revision });
}
