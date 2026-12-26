import { t } from '#lib/i18n/t.js';
import { error, json } from '@sveltejs/kit';
import * as v from 'valibot';
import { requireSession } from '#lib/auth/guard.server.js';
import { redeemPairing } from '#lib/providers/freebox.server.js';
import { deleteSource, getConfig, saveSource } from '#lib/config/load.server.js';
import { SourceEditSchema } from '#lib/config/schema.js';
import { sourceById } from '#lib/config/sources.js';

/** Écrit ou retire une source. La réponse ne contient jamais de valeur. */
export async function POST({ request, url, cookies }) {
	requireSession(request, url, cookies);
	const parsed = v.safeParse(SourceEditSchema, await request.json().catch(() => null));
	if (!parsed.success) error(400, t('Modification invalide'));
	const { revision, id, remove } = parsed.output;
	const kind = parsed.output.kind ?? id;
	// Un appairage de Freebox : sa référence devient le jeton reçu, qui n'est jamais passé par le navigateur.
	const values =
		kind === 'freebox'
			? {
					...parsed.output.values,
					key: redeemPairing(parsed.output.values?.key, parsed.output.values?.url)
				}
			: parsed.output.values;
	if (!sourceById(kind)) error(400, t('Source inconnue'));
	if (revision !== getConfig().revision) {
		error(409, t('La configuration a changé depuis le chargement de la page'));
	}
	const result = remove ? deleteSource(id) : saveSource(id, values, kind);
	if (result.errors.length) {
		return json({ ok: false, errors: result.errors, revision: result.revision }, { status: 422 });
	}
	return json({ ok: true, revision: result.revision });
}
