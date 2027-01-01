/**
 * Filtres d'affichage locaux de la carte Réseau local (stockés dans le navigateur, jamais dans le YAML).
 * @typedef {{
 *   wifi: boolean,
 *   wired: boolean,
 *   offline: boolean,
 *   off: Record<string, boolean>,
 *   open: Record<string, boolean>
 * }} LanFilters
 */

/** Clé localStorage partagée pour conserver les filtres d'une visite à l'autre. */
export const LAN_FILTERS_STORAGE_KEY = 'preemdesk.lan.filters';

/** Valeurs par défaut : tout affiché, hors ligne replié. @returns {LanFilters} */
export function defaultLanFilters() {
	return { wifi: true, wired: true, offline: false, off: {}, open: {} };
}

/**
 * Lit un objet sauvegardé (JSON) et le normalise dans la forme attendue.
 * @param {unknown} saved
 * @returns {{ wifi: boolean, wired: boolean, offline: boolean, off: Record<string, boolean> }}
 */
export function parseLanFilters(saved) {
	if (!saved || typeof saved !== 'object') {
		return { wifi: true, wired: true, offline: false, off: {} };
	}
	const obj = /** @type {Record<string, unknown>} */ (saved);
	/** @type {Record<string, boolean>} */
	const off = {};
	if (obj.off && typeof obj.off === 'object') {
		for (const [k, v] of Object.entries(/** @type {Record<string, unknown>} */ (obj.off))) {
			if (v === true) off[k] = true;
		}
	}
	return {
		wifi: obj.wifi !== false,
		wired: obj.wired !== false,
		offline: obj.offline === true,
		off
	};
}

/**
 * Indique si au moins une case d'affichage (Connexion ou Type d'appareil) est décochée.
 * @param {LanFilters} filters
 */
export function hasHiddenLanFilter(filters) {
	return !filters.wired || !filters.wifi || Object.values(filters.off ?? {}).some(Boolean);
}

/**
 * Nombre d'appareils masqués par les cases Connexion (Câble, Wi-Fi) et Types d'appareils.
 * Compte les appareils en ligne, plus les hors ligne lorsque HORS LIGNE est actif.
 * @param {Array<{ online?: boolean, link?: string, kind?: string }>} devices
 * @param {LanFilters} filters
 */
export function countHiddenLanDevices(devices, filters) {
	if (!Array.isArray(devices) || !devices.length) return 0;
	let hidden = 0;
	for (const d of devices) {
		if (!filters.offline && !d.online) continue;
		const linkHidden = d.link === 'wifi' ? !filters.wifi : !filters.wired;
		const kindHidden = Boolean(d.kind && filters.off?.[d.kind]);
		if (linkHidden || kindHidden) hidden += 1;
	}
	return hidden;
}
