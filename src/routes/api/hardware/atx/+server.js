import { t } from '#lib/i18n/t.js';
import { error, json } from '@sveltejs/kit';
import { areActionsOn } from '#lib/actions/wake.server.js';
import { ADMIN_COOKIE, isUnlocked, touch } from '#lib/auth/admin-mode.server.js';
import { checkWriteRequest } from '#lib/auth/guard.server.js';
import { triggerPikvmAtx } from '#lib/providers/hardware.server.js';
import { request } from '#lib/providers/http.server.js';
import { announce } from '#lib/providers/events.server.js';
import { expectChange } from '#lib/providers/index.server.js';

/** Le temps qu'une machine change d'état après l'impulsion ; la page relit la carte pendant ce temps. */
const CHANGE_MS = 60_000;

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
	const res = await triggerPikvmAtx(source, action, request).catch(() => ({
		ok: false,
		status: 502,
		message: t('Échec de la commande ATX')
	}));
	const order = { action: action.toUpperCase(), name: source.slice(0, 60) };
	if (!res.ok) {
		announce('alert', t('log.atx.failed', { ...order, reason: res.message }));
		return json({ ok: false, message: res.message }, { status: res.status });
	}
	announce('info', t('log.atx.sent', order));
	expectChange('kvm', CHANGE_MS);
	return json({ ok: true, message: res.message });
}
