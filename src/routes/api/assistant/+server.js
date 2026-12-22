import { json } from '@sveltejs/kit';
import { requireAdminRead } from '#lib/auth/guard.server.js';
import { LEVELS, levelOf } from '#lib/assistant/reads.js';
import { catalog } from '#lib/assistant/reads.server.js';

/**
 * Les lectures de l'assistant permises à un niveau (`?level=facts|logs|all`). Du réseau local
 * (hooks.server.js), en mode admin.
 */
export function GET({ url, cookies }) {
	requireAdminRead(cookies);
	const level = levelOf(url.searchParams.get('level'));
	return json({ levels: LEVELS, level, reads: catalog(level) });
}
