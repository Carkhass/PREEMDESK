import { error, json } from '@sveltejs/kit';
import { touch } from '#lib/auth/admin-mode.server.js';
import { requireAdminRead } from '#lib/auth/guard.server.js';
import { levelOf } from '#lib/assistant/reads.js';
import { ReadError, runRead } from '#lib/assistant/reads.server.js';

/**
 * Une lecture de l'assistant, telle qu'elle partirait vers un modèle : masquée, à son niveau. Les paramètres de
 * l'adresse sont ses arguments (`/api/assistant/container_logs?name=sonarr&minutes=30&level=logs`). Du réseau
 * local (hooks.server.js), en mode admin.
 */
export async function GET({ params, url, cookies }) {
	touch(requireAdminRead(cookies));
	const { level: asked, ...args } = Object.fromEntries(url.searchParams);
	const level = levelOf(asked);
	try {
		const data = await runRead(params.read, args, level);
		return json({ read: params.read, level, data }, { headers: { 'Cache-Control': 'no-store' } });
	} catch (failure) {
		if (failure instanceof ReadError) error(400, failure.message);
		throw failure;
	}
}
