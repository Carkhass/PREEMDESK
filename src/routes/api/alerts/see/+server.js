import { t } from '#lib/i18n/t.js';
import { error, json } from '@sveltejs/kit';
import { checkOrigin } from '#lib/auth/guard.server.js';
import { seeAlert } from '#lib/providers/index.server.js';

/** Marque une alerte comme vue : elle ne déclenche plus d'effet tant qu'elle ne change pas. */
export async function POST({ request, url }) {
	checkOrigin(request, url);
	const { id } = await request.json().catch(() => ({}));
	if (typeof id !== 'string' || !seeAlert(id)) error(404, t('Alerte inconnue'));
	return json({ ok: true });
}
