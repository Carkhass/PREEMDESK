import { error, json } from '@sveltejs/kit';
import * as v from 'valibot';
import { EditsSchema } from '#lib/config/schema.js';
import { canEditConfig, getConfig, saveEdits } from '#lib/config/load.server.js';

const MAX_BODY_BYTES = 64 * 1024;

/**
 * Écrit dans le YAML la disposition, l'apparence, l'ordre des services, les nœuds non surveillés ou éteints, ou les gravités. Le schéma écarte tout autre champ :
 * cette route ne peut ni lire ni changer une source ou une clé.
 */
export async function POST({ request, url }) {
	if (!canEditConfig()) error(403, 'Écriture de la configuration désactivée');

	// Un autre site ne doit pas pouvoir réorganiser le tableau depuis le navigateur d'un visiteur.
	const origin = request.headers.get('origin');
	const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? url.host;
	if (!origin || new URL(origin).host !== host) error(403, 'Origine refusée');
	if (!request.headers.get('content-type')?.startsWith('application/json')) {
		error(415, 'JSON attendu');
	}
	if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) {
		error(413, 'Requête trop lourde');
	}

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
