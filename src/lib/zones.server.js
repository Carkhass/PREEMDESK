import { getConfig } from '#lib/config/load.server.js';
import { DEFAULT_LAN, zoneAllows, zoneOf } from './zones.js';

/** `?zone=outside` montre la page comme l'extérieur la voit, jusqu'à `?zone=lan` : pour vérifier. */
export const PREVIEW_COOKIE = 'preemdesk_zone';

/**
 * La zone d'une visite, d'après la config (`zones.lan`, `zones.proxies`). L'aperçu demandé par le
 * cookie ne fait que retirer des droits : il ne rend jamais local un visiteur extérieur.
 * @param {{
 *   peer: string | null | undefined,
 *   header: (name: string) => string | null | undefined,
 *   preview?: string | null
 * }} visit
 * @returns {import('./zones.js').Zone}
 */
export function visitZone({ preview, ...visit }) {
	const zones = getConfig().config.zones;
	const detected = zoneOf({
		...visit,
		lan: zones?.lan ?? DEFAULT_LAN,
		proxies: zones?.proxies ?? DEFAULT_LAN
	});
	return preview === 'outside' ? 'outside' : detected;
}

/**
 * Ce que l'extérieur garde en plus de l'affichage (`zones.outside`).
 * @param {typeof import('./zones.js').OUTSIDE_EXTRAS[number]} extra
 * @param {import('./zones.js').Zone} zone
 */
export const allowedIn = (extra, zone) => zoneAllows(getConfig().config.zones, extra, zone);

/**
 * Les données d'une carte, telles qu'une zone peut les voir : de l'extérieur, les notes restent
 * chez soi, sauf si `zones.outside` les nomme.
 * @param {string} type
 * @param {any} result
 * @param {import('./zones.js').Zone} zone
 */
export function screenWidget(type, result, zone) {
	if (type === 'notes' && !allowedIn('notes', zone)) {
		return { data: { files: {}, writable: false, hidden: true }, status: 'ok', source: 'live' };
	}
	return result;
}
