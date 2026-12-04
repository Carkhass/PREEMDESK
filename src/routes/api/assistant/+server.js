import { error, json } from '@sveltejs/kit';
import { hasSession } from '#lib/auth/guard.server.js';
import { LEVELS, levelOf } from '#lib/assistant/reads.js';
import { catalog } from '#lib/assistant/reads.server.js';

/**
 * Les lectures de l'assistant permises à un niveau (`?level=facts|logs|all`). Du réseau local
 * (hooks.server.js), avec la session admin.
 */
export function GET({ url, cookies }) {
	if (!hasSession(cookies)) error(401, 'Session admin requise');
	const level = levelOf(url.searchParams.get('level'));
	return json({ levels: LEVELS, level, reads: catalog(level) });
}
