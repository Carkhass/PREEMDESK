import { getConfig } from '#lib/config/load.server.js';
import { DEFAULT_LAN, addressKey, explainVisit, visitorOf, zoneAllows } from './zones.js';

/** `?zone=outside` montre la page comme l'extérieur la voit, jusqu'à `?zone=lan` : pour vérifier. */
export const PREVIEW_COOKIE = 'preemdesk_zone';

/**
 * La zone d'une visite et sa raison, d'après la config (`zones.lan`, `zones.proxies`). L'aperçu demandé
 * par le cookie ne fait que retirer des droits : il ne rend jamais local un visiteur extérieur.
 * @param {{
 *   peer: string | null | undefined,
 *   header: (name: string) => string | null | undefined,
 *   preview?: string | null
 * }} visit
 */
export function visitZone({ preview, ...visit }) {
	const zones = getConfig().config.zones;
	const detected = explainVisit({
		...visit,
		lan: zones?.lan ?? DEFAULT_LAN,
		proxies: zones?.proxies ?? DEFAULT_LAN,
		strict: !!zones?.proxies
	});
	return preview === 'outside'
		? { ...detected, zone: /** @type {const} */ ('outside'), preview: true }
		: { ...detected, preview: false };
}

/**
 * Qui frappe : la clé de l'adresse du visiteur, pour le frein des mots de passe.
 * @param {{ peer: string | null | undefined, header: (name: string) => string | null | undefined }} visit
 */
export const visitorKey = (visit) =>
	addressKey(visitorOf({ ...visit, proxies: getConfig().config.zones?.proxies ?? DEFAULT_LAN }));

/**
 * Ce que l'extérieur garde en plus de l'affichage (`zones.outside`).
 * @param {typeof import('./zones.js').OUTSIDE_EXTRAS[number]} extra
 * @param {import('./zones.js').Zone} zone
 */
export const allowedIn = (extra, zone) => zoneAllows(getConfig().config.zones, extra, zone);

/**
 * Le journal tel qu'une zone peut le lire : de l'extérieur, ni les déverrouillages du terminal, ni ce
 * que voient les caméras (sauf si `zones.outside` les nomme).
 * @template {{ text: string }} Line
 * @param {Line[]} lines
 * @param {import('./zones.js').Zone} zone
 */
export function screenLines(lines, zone) {
	if (zone === 'lan') return lines;
	const cameras = allowedIn('cameras', zone);
	return lines.filter(
		({ text }) => !text.startsWith('[terminal]') && (cameras || !text.startsWith('[frigate]'))
	);
}

/**
 * Les données d'une carte, telles qu'une zone peut les voir : de l'extérieur, les notes, les caméras
 * (légendes comprises) et les lignes sensibles du journal restent chez soi, sauf si `zones.outside` le dit.
 * @param {string} type
 * @param {any} result
 * @param {import('./zones.js').Zone} zone
 */
export function screenWidget(type, result, zone) {
	if (type === 'notes' && !allowedIn('notes', zone)) {
		return { data: { files: {}, writable: false, hidden: true }, status: 'ok', source: 'live' };
	}
	if (type === 'cameras' && !allowedIn('cameras', zone) && result?.data) {
		const cams = (result.data.cams ?? []).map((/** @type {any} */ { id, name }) => ({
			id,
			name,
			hidden: true
		}));
		return { ...result, data: { cams, event: null } };
	}
	// La box : de l'extérieur, le nombre d'appareils connectés, jamais leurs noms.
	if (type === 'router' && zone !== 'lan' && result?.data?.devices) {
		return { ...result, data: { ...result.data, devices: { ...result.data.devices, names: [] } } };
	}
	if (type === 'terminal' && zone !== 'lan' && result?.data?.lines) {
		return { ...result, data: { ...result.data, lines: screenLines(result.data.lines, zone) } };
	}
	return result;
}
