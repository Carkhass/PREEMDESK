import { json } from '@sveltejs/kit';
import { getConfig } from '#lib/config/load.server.js';

/** Révision de la config : le navigateur recharge la page quand elle change. */
export function GET() {
	return json({ revision: getConfig().revision });
}
