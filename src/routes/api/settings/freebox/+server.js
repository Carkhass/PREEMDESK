import { t } from '#lib/i18n/t.js';
import { error, json } from '@sveltejs/kit';
import * as v from 'valibot';
import { requireSession } from '#lib/auth/guard.server.js';
import { Http } from '#lib/sources/common.js';
import { pairingStatus, startPairing } from '#lib/providers/freebox.server.js';

const Ask = v.union([
	v.object({ url: Http }),
	v.object({ id: v.pipe(v.string(), v.regex(/^[a-f0-9]{32}$/)) })
]);

/**
 * L'appairage d'une Freebox, depuis les réglages : `{ url }` le lance (la box affiche la demande sur son
 * écran), `{ id }` dit où il en est. Le jeton reçu reste au serveur : le navigateur n'a que la référence.
 */
export async function POST({ request, url, cookies }) {
	requireSession(request, url, cookies);
	const parsed = v.safeParse(Ask, await request.json().catch(() => null));
	if (!parsed.success) error(400, t('Demande invalide'));
	const ask = parsed.output;
	try {
		const result = 'url' in ask ? await startPairing(ask.url) : await pairingStatus(ask.id);
		return json({ ok: true, ...result });
	} catch (problem) {
		return json({ ok: false, message: /** @type {Error} */ (problem).message }, { status: 502 });
	}
}
