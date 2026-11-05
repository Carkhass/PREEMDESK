import { error, json } from '@sveltejs/kit';
import * as v from 'valibot';
import { checkWriteRequest } from '#lib/auth/guard.server.js';
import { EditsSchema } from '#lib/config/schema.js';
import { getConfig, saveEdits } from '#lib/config/load.server.js';

/**
 * Écrit dans le YAML la disposition, l'apparence, l'ordre des services, les nœuds non surveillés ou éteints, ou les gravités. Le schéma écarte tout autre champ :
 * cette route ne peut ni lire ni changer une source ou une clé.
 */
export async function POST({ request, url }) {
	checkWriteRequest(request, url);

	const body = await request.json().catch(() => null);
	const parsed = v.safeParse(EditsSchema, body);
	if (!parsed.success) error(400, 'Modifications invalides');

	const { revision, ...edits } = parsed.output;
	if (revision !== getConfig().revision) {
		error(409, 'La configuration a changé depuis le chargement de la page');
	}

	const result = saveEdits(edits);
	if (result.errors.length) {
		return json({ ok: false, errors: result.errors }, { status: 422 });
	}
	return json({ ok: true, revision: result.revision });
}
