import { t } from '#lib/i18n/t.js';
import { json } from '@sveltejs/kit';
import { requireSession } from '#lib/auth/guard.server.js';
import { endSessions, newToken, tokenHash } from '#lib/assistant/mcp.server.js';
import { writeMcpHash } from '#lib/config/load.server.js';
import { announce } from '#lib/providers/events.server.js';

/**
 * Le jeton MCP de l'assistant : un nouveau (il remplace l'ancien), montré une seule fois ; `.env` n'en garde que
 * l'empreinte. Les sessions ouvertes avec l'ancien se ferment.
 */
export function POST({ request, url, cookies }) {
	requireSession(request, url, cookies);
	const token = newToken();
	const refused = writeMcpHash(tokenHash(token));
	if (refused) return json({ ok: false, message: refused }, { status: 409 });
	endSessions();
	announce('info', t('[assistant] jeton MCP créé'));
	return json({ ok: true, token });
}

/** Retire le jeton : `/mcp` se ferme. */
export function DELETE({ request, url, cookies }) {
	requireSession(request, url, cookies);
	const refused = writeMcpHash(null);
	if (refused) return json({ ok: false, message: refused }, { status: 409 });
	endSessions();
	announce('info', t('[assistant] jeton MCP retiré'));
	return json({ ok: true });
}
