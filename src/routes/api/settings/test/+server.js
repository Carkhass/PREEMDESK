import { t } from '#lib/i18n/t.js';
import { error, json } from '@sveltejs/kit';
import * as v from 'valibot';
import { requireSession } from '#lib/auth/guard.server.js';
import { redeemPairing } from '#lib/providers/freebox.server.js';
import { sourceToTest } from '#lib/config/load.server.js';
import { SourceTestSchema } from '#lib/config/schema.js';
import { probeSource } from '#lib/providers/probe.server.js';

/** Essaie une source avec les valeurs du formulaire, sans rien écrire. */
export async function POST({ request, url, cookies }) {
	requireSession(request, url, cookies);
	const parsed = v.safeParse(SourceTestSchema, await request.json().catch(() => null));
	if (!parsed.success) error(400, t('Test invalide'));
	const { id } = parsed.output;
	const kind = parsed.output.kind ?? id;
	const typed =
		kind === 'freebox'
			? {
					...parsed.output.values,
					key: redeemPairing(parsed.output.values?.key, parsed.output.values?.url)
				}
			: parsed.output.values;
	const { values, errors } = sourceToTest(id, typed, kind);
	if (errors.length) return json({ ok: false, errors, message: errors[0].message });
	return json(await probeSource(kind, values));
}
