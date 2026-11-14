/** Durées proposées par la carte Ressources, avec leur longueur en heures. */
export const RANGES = [
	{ id: '1h', label: '1 H', hours: 1 },
	{ id: '12h', label: '12 H', hours: 12 },
	{ id: '24h', label: '24 H', hours: 24 },
	{ id: '1w', label: '1 SEM', hours: 168 },
	{ id: '1m', label: '1 MOIS', hours: 720 },
	{ id: '1y', label: '1 AN', hours: 8760 }
];

/** @typedef {typeof RANGES[number]} Range */

/**
 * La durée choisie, 24 h par défaut.
 * @param {string | undefined} id
 * @returns {Range}
 */
export const rangeOf = (id) => RANGES.find((range) => range.id === id) ?? RANGES[2];

/**
 * « Il y a » court : minutes, heures, jours ou mois.
 * @param {number} hours
 */
export function ago(hours) {
	if (hours < 2) return `${Math.round(hours * 60)}m`;
	if (hours < 48) return `${Math.round(hours)}h`;
	if (hours < 1440) return `${Math.round(hours / 24)}j`;
	return `${Math.round(hours / 730)} mois`;
}

/**
 * Les graduations sous les courbes, de la plus ancienne à la plus récente (« now » à part).
 * @param {Range} range
 */
export const axisTicks = (range) =>
	[1, 0.75, 0.5, 0.25].map((part) => `-${ago(range.hours * part)}`);

/**
 * L'heure d'un point, au format qui convient à la durée affichée.
 * @param {number | null | undefined} seconds
 * @param {Range} range
 */
export function clock(seconds, range) {
	if (typeof seconds !== 'number') return '—';
	const date = new Date(seconds * 1000);
	const time = date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
	const day = date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
	if (range.hours >= 8760) return day;
	if (range.hours > 24) return `${day} ${time}`;
	return date.getDate() === new Date().getDate() ? time : `hier ${time}`;
}
