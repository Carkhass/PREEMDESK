import { json } from '@sveltejs/kit';
import { ADMIN_COOKIE, adminState } from '#lib/auth/admin-mode.server.js';
import { getConfig, isTerminalOff } from '#lib/config/load.server.js';
import { dockerHostAddress } from '#lib/providers/index.server.js';
import { machinesOf } from '#lib/terminal/machines.js';

/**
 * Le terminal : retiré (`off`) ou non, ouvert ou non pour ce navigateur (le mode admin, `/api/admin`), et
 * les machines que Preemdesk connaît, à proposer sous le shell (seulement une fois ouvert).
 * @type {import('./$types').RequestHandler}
 */
export async function GET({ cookies }) {
	const off = isTerminalOff();
	const unlocked = !off && adminState(cookies.get(ADMIN_COOKIE)).unlocked;
	return json({
		off,
		unlocked,
		machines: unlocked
			? machinesOf(getConfig().config.providers, { dockerHost: await dockerHostAddress() })
			: []
	});
}
