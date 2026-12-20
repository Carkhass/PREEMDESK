import { json } from '@sveltejs/kit';
import { version } from '$app/env';
import { getConfig } from '#lib/config/load.server.js';

/**
 * Révision de la config : le navigateur recharge ses données quand elle change. Version du build : une page
 * restée ouverte sur un autre build (image mise à jour) se recharge entière, sans quoi elle garde l'ancien code.
 */
export function GET() {
	return json({ revision: getConfig().revision, version });
}
