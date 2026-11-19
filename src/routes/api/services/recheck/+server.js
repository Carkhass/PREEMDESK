import { json } from '@sveltejs/kit';
import { checkOrigin } from '#lib/auth/guard.server.js';
import { getConfig } from '#lib/config/load.server.js';
import { fetchWidget, recheckServices } from '#lib/providers/index.server.js';
import { screenWidget } from '#lib/zones.server.js';

/** Un clic toutes les 3 s suffit : en deçà, on rend la dernière vérification sans relancer les pings. */
const MIN_GAP_MS = 3000;
let last = 0;

/**
 * Revérifie les services tout de suite (bouton ↻ de la carte Services), après une correction : sans
 * attendre le prochain relevé ni le cache. Rend les données fraîches de la carte.
 */
export async function POST({ request, url, locals }) {
	checkOrigin(request, url);
	const now = Date.now();
	const again = now - last >= MIN_GAP_MS;
	if (again) last = now;
	const widget = again ? await recheckServices() : await fetchWidget('services');
	return json({ ...screenWidget('services', widget, locals.zone), revision: getConfig().revision });
}
