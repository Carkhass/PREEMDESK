import { getConfig } from '#lib/config/load.server.js';
import { screenGitData } from '#lib/providers/git.js';
import { anonymousScene } from '#lib/providers/lan.js';
import {
	DEFAULT_LAN,
	addressKey,
	explainVisit,
	inRanges,
	parseAddress,
	visitorOf,
	zoneAllows
} from './zones.js';

/** `?zone=outside` montre la page comme l'extérieur la voit, jusqu'à `?zone=lan` : pour vérifier. */
export const PREVIEW_COOKIE = 'preemdesk_zone';

/** @type {WeakMap<Request, boolean>} */
const proxyTrust = new WeakMap();

/**
 * La connexion directe vient-elle d'un proxy déclaré dans `zones.proxies` (ou du réseau local par défaut) ?
 * Seul un proxy de confiance est cru pour les en-têtes `X-Forwarded-*`.
 * @param {string | null | undefined} peer
 */
export function isTrustedProxy(peer) {
	const direct = parseAddress(peer);
	if (!direct) return false;
	return inRanges(direct, getConfig().config.zones?.proxies ?? DEFAULT_LAN);
}

/**
 * Enregistre si la requête HTTP vient d'un proxy de confiance (appelé dans `hooks.server.js`).
 * @param {Request} request
 * @param {boolean} trusted
 */
export function markProxyTrust(request, trusted) {
	proxyTrust.set(request, trusted);
}

/**
 * La requête HTTP provient-elle d'un proxy de confiance ? Faux par défaut (fail-closed).
 * @param {Request} request
 */
export const isTrustedRequest = (request) => proxyTrust.get(request) === true;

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
 * Sans `zones.proxies` déclaré, `externalOnly` empêche une machine du LAN de forger des adresses
 * privées dans `X-Forwarded-For` tout en gardant un compteur par visiteur externe derrière un proxy.
 * @param {{ peer: string | null | undefined, header: (name: string) => string | null | undefined }} visit
 */
export function visitorKey(visit) {
	const zones = getConfig().config.zones;
	return addressKey(
		visitorOf({
			...visit,
			lan: zones?.lan ?? DEFAULT_LAN,
			proxies: zones?.proxies ?? DEFAULT_LAN,
			externalOnly: !zones?.proxies
		})
	);
}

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
		({ text }) => !/^\[(terminal|admin)\]/.test(text) && (cameras || !text.startsWith('[frigate]'))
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
	// La scène du réseau : de l'extérieur, les places et les débits, jamais les noms des appareils.
	if (type === 'lan' && zone !== 'lan' && result?.data) {
		return { ...result, data: anonymousScene(result.data) };
	}
	// La box : de l'extérieur, le nombre d'appareils connectés, jamais leurs noms.
	if (type === 'router' && zone !== 'lan' && result?.data?.devices) {
		return { ...result, data: { ...result.data, devices: { ...result.data.devices, names: [] } } };
	}
	if (type === 'terminal' && zone !== 'lan' && result?.data?.lines) {
		return { ...result, data: { ...result.data, lines: screenLines(result.data.lines, zone) } };
	}
	// Un dossier ou un album d'Immich : des photos à soi, qui restent sur le réseau local.
	if (type === 'gallery' && zone !== 'lan' && result?.data?.personal) {
		return { ...result, data: { ...result.data, images: [], hidden: true } };
	}
	// Les réglages du tarif électrique ne servent qu'à la fiche de la carte, qui ne s'ouvre pas de l'extérieur.
	if (type === 'energy' && zone !== 'lan' && result?.data) {
		return { ...result, data: { ...result.data, tariffSettings: undefined } };
	}
	// Les journaux en direct des conteneurs restent sur le réseau local.
	if (type === 'containers' && zone !== 'lan' && result?.data) {
		return { ...result, data: { ...result.data, logs: false } };
	}
	// Carte Git : hors LAN, les dépôts privés (ou de visibilité inconnue) n'existent pas et le trafic ne part jamais.
	if (type === 'git' && zone !== 'lan' && result?.data) {
		return { ...result, data: screenGitData(result.data) };
	}
	// Alertes : hors LAN, aucune alerte portant sur un dépôt Git privé (ou de visibilité inconnue) ne sort.
	if (type === 'alerts' && zone !== 'lan' && Array.isArray(result?.data?.alerts)) {
		return {
			...result,
			data: {
				...result.data,
				alerts: result.data.alerts.filter((/** @type {any} */ alert) => alert?.private !== true)
			}
		};
	}
	return result;
}
