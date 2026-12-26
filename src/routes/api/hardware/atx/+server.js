import { t } from '#lib/i18n/t.js';
import { error, json } from '@sveltejs/kit';
import { areActionsOn } from '#lib/actions/wake.server.js';
import { ADMIN_COOKIE, isUnlocked, touch } from '#lib/auth/admin-mode.server.js';
import { checkWriteRequest } from '#lib/auth/guard.server.js';
import { triggerPikvmAtx } from '#lib/providers/hardware.server.js';
import { request } from '#lib/providers/http.server.js';
import { forgetWidget } from '#lib/providers/index.server.js';

/** @param {import('@sveltejs/kit').Cookies} cookies */
function requireAdmin(cookies) {
	const token = cookies.get(ADMIN_COOKIE);
	if (!token || !isUnlocked(token)) error(401, t('Mode admin fermé'));
	return token;
}

/** @type {import('./$types').RequestHandler} */
export async function POST({ request: req, url, cookies }) {
	checkWriteRequest(req, url);
	const token = requireAdmin(cookies);
	if (!areActionsOn()) error(403, t('Actions coupées (PREEMDESK_ACTIONS)'));
	const body = await req.json().catch(() => null);
	const source = typeof body?.source === 'string' ? body.source : '';
	const action = body?.action;
	if (!source || (action !== 'on' && action !== 'off' && action !== 'reset')) {
		error(400, t('Paramètres ATX attendus'));
	}
	touch(token);
	try {
		const res = await triggerPikvmAtx(source, action, request);
		if (!res.ok) return json({ ok: false, message: res.message }, { status: res.status });
		forgetWidget('kvm');
		forgetWidget(`kvm@${source}`);
		return json({ ok: true, message: res.message });
	} catch {
		return json({ ok: false, message: t('Échec de la commande ATX') }, { status: 502 });
	}
}
