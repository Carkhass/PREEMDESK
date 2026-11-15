import { error, json } from '@sveltejs/kit';
import { checkPassword } from '#lib/auth/session.server.js';
import { getConfig, readTerminalPassword } from '#lib/config/load.server.js';
import { announce } from '#lib/providers/events.server.js';
import { closeShells } from '#lib/terminal/socket.server.js';
import { machinesOf } from '#lib/terminal/machines.js';
import { dockerHostAddress } from '#lib/providers/index.server.js';
import {
	IDLE_MS,
	MAX_MS,
	UNLOCK_COOKIE,
	isUnlocked,
	lock,
	terminalAvailable,
	terminalClosedBy,
	unlock,
	unlockThrottle
} from '#lib/terminal/unlock.server.js';

/**
 * Le verrou du terminal. GET : peut-il s'ouvrir (sinon, pourquoi), l'est-il pour ce navigateur, et
 * les machines que Preemdesk connaît, à proposer sous le shell (seulement une fois ouvert).
 * POST : UNLOCK. DELETE : LOCK.
 */

/**
 * Seule cette page peut déverrouiller : un autre site ne doit pas pouvoir essayer des mots de passe
 * depuis le navigateur d'un visiteur.
 * @param {Request} request
 * @param {URL} url
 */
function checkOrigin(request, url) {
	const origin = request.headers.get('origin');
	const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? url.host;
	if (!origin || new URL(origin).host !== host) error(403, 'Origine refusée');
}

/**
 * Le cookie ne part que vers l'API du terminal, jamais lisible par la page.
 * @param {URL} url
 * @param {Request} request
 */
function cookieOptions(url, request) {
	const forwarded = request.headers.get('x-forwarded-proto');
	return {
		path: '/api/terminal',
		httpOnly: true,
		sameSite: /** @type {const} */ ('strict'),
		// Sur le LAN en http, un cookie `secure` ne reviendrait jamais.
		secure: (forwarded ?? url.protocol.replace(':', '')) === 'https',
		maxAge: MAX_MS / 1000
	};
}

/** @type {import('./$types').RequestHandler} */
export async function GET({ cookies }) {
	const closedBy = terminalClosedBy();
	const available = closedBy === null;
	const unlocked = available && isUnlocked(cookies.get(UNLOCK_COOKIE));
	return json({
		available,
		closedBy,
		unlocked,
		idleMinutes: IDLE_MS / 60000,
		machines: unlocked
			? machinesOf(getConfig().config.providers, { dockerHost: await dockerHostAddress() })
			: []
	});
}

/** @type {import('./$types').RequestHandler} */
export async function POST({ request, url, cookies }) {
	checkOrigin(request, url);
	if (!terminalAvailable()) error(403, 'Terminal désactivé');
	const throttle = unlockThrottle();
	const wait = throttle.wait();
	if (wait) {
		return json(
			{ ok: false, message: `Trop d'essais : réessaie dans ${wait} s.` },
			{ status: 429 }
		);
	}
	const body = await request.json().catch(() => null);
	if (!checkPassword(body?.password, readTerminalPassword())) {
		throttle.fail();
		announce('alert', '[terminal] UNLOCK refusé : mot de passe incorrect');
		return json({ ok: false, message: 'Mot de passe incorrect.' }, { status: 401 });
	}
	throttle.succeed();
	lock(cookies.get(UNLOCK_COOKIE));
	cookies.set(UNLOCK_COOKIE, unlock(), cookieOptions(url, request));
	announce('info', '[terminal] déverrouillé');
	return json({ ok: true });
}

/** @type {import('./$types').RequestHandler} */
export function DELETE({ request, url, cookies }) {
	checkOrigin(request, url);
	const token = cookies.get(UNLOCK_COOKIE);
	if (token && isUnlocked(token)) announce('muted', '[terminal] verrouillé');
	closeShells(token);
	lock(token);
	cookies.delete(UNLOCK_COOKIE, { path: '/api/terminal' });
	return json({ ok: true });
}
