import { json } from '@sveltejs/kit';
import { getConfig } from '#lib/config/load.server.js';
import { version } from '#lib/version.server.js';

/**
 * L'état de Preemdesk, pour le HEALTHCHECK de l'image et un Uptime Kuma : `ok`, ou `degraded` quand le
 * YAML a des erreurs (la dernière version valide reste en service). Toujours 200 : le serveur répond.
 * De l'extérieur, ni version ni commit.
 */
export function GET({ locals }) {
	const { revision, errors } = getConfig();
	const lan = locals.zone === 'lan';
	return json({
		status: errors.length ? 'degraded' : 'ok',
		uptime: Math.round(process.uptime()),
		config: { revision, errors: errors.length },
		...(lan && { version: version(), commit: process.env.PREEMDESK_COMMIT?.slice(0, 7) || null })
	});
}
