import { t } from '#lib/i18n/t.js';
import { error, json } from '@sveltejs/kit';
import { allowWake, areActionsOn, wake, wakeList } from '#lib/actions/wake.server.js';
import { ADMIN_COOKIE, isUnlocked, touch } from '#lib/auth/admin-mode.server.js';
import { checkWriteRequest } from '#lib/auth/guard.server.js';

/**
 * Le réveil des appareils, en mode admin seulement. GET : la liste. PUT : autoriser ou retirer un
 * appareil. POST : en réveiller un, s'il est autorisé.
 */

/** @param {import('@sveltejs/kit').Cookies} cookies */
function requireAdmin(cookies) {
	const token = cookies.get(ADMIN_COOKIE);
	if (!token || !isUnlocked(token)) error(401, t('Mode admin fermé'));
	return token;
}

/** @type {import('./$types').RequestHandler} */
export async function GET({ cookies }) {
	requireAdmin(cookies);
	const enabled = areActionsOn();
	return json({ enabled, devices: enabled ? await wakeList() : [] });
}

/**
 * @param {import('./$types').RequestEvent} event
 * @param {(body: any) => Promise<string | null>} act
 */
async function change({ request, url, cookies }, act) {
	checkWriteRequest(request, url);
	const token = requireAdmin(cookies);
	if (!areActionsOn()) error(403, t('Actions coupées (PREEMDESK_ACTIONS)'));
	const body = await request.json().catch(() => null);
	if (typeof body?.id !== 'string') error(400, t('Appareil attendu'));
	touch(token);
	const message = await act(body);
	if (message) return json({ ok: false, message }, { status: 409 });
	return json({ ok: true, enabled: true, devices: await wakeList() });
}

/** @type {import('./$types').RequestHandler} */
export const PUT = (event) => change(event, ({ id, allowed }) => allowWake(id, allowed === true));

/** @type {import('./$types').RequestHandler} */
export const POST = (event) => change(event, ({ id }) => wake(id));
