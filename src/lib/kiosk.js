/**
 * Les réglages d'un écran dédié, lus dans son adresse : chaque écran a les siens, sans toucher au YAML.
 * - `?rotate=60` : passe au desk suivant toutes les 60 s (10 s au moins), sauf si quelqu'un s'en sert ;
 * - `?shift=1` : décale la page de quelques pixels toutes les deux minutes, contre le marquage d'un OLED ;
 * - `?sleep=23-7` (ou `23:30-6:45`) : écran noir pendant ces heures ; un toucher le rallume 5 min.
 */
export const MIN_ROTATE_S = 10;
/** Un toucher pendant la veille rallume l'écran ce temps-là. */
export const WAKE_MS = 5 * 60 * 1000;
/** Le décalage change à ce rythme, d'au plus `SHIFT_PX` dans chaque sens. */
export const SHIFT_MS = 2 * 60 * 1000;
export const SHIFT_PX = 3;

/** @param {string} text `23`, `23:30` → minutes depuis minuit, ou null. */
function minutesOf(text) {
	const match = /^(\d{1,2})(?::(\d{2}))?$/.exec(text.trim());
	if (!match) return null;
	const [h, m] = [Number(match[1]), Number(match[2] ?? 0)];
	return h < 24 && m < 60 ? h * 60 + m : null;
}

/**
 * Une plage d'heures, `23-7` ou `23:30-6:45`, qui peut passer minuit ; null si elle ne se lit pas.
 * @param {string | null | undefined} text
 * @returns {{ from: number, to: number } | null}
 */
export function hoursRange(text) {
	const [from, to] = String(text ?? '')
		.split('-')
		.map(minutesOf);
	return from != null && to != null && from !== to ? { from, to } : null;
}

/**
 * @param {URLSearchParams} params
 * @returns {{ rotate: number, shift: boolean, sleep: { from: number, to: number } | null }}
 */
export function kioskOptions(params) {
	const seconds = Number(params.get('rotate'));
	return {
		rotate:
			Number.isFinite(seconds) && seconds > 0 ? Math.max(MIN_ROTATE_S, Math.round(seconds)) : 0,
		shift: params.get('shift') === '1',
		sleep: hoursRange(params.get('sleep'))
	};
}

/**
 * L'heure tombe-t-elle dans la veille ? Elle peut passer minuit (23-7).
 * @param {{ from: number, to: number } | null} sleep
 * @param {Date} date
 */
export function isAsleep(sleep, date) {
	if (!sleep) return false;
	const now = date.getHours() * 60 + date.getMinutes();
	return sleep.from < sleep.to
		? now >= sleep.from && now < sleep.to
		: now >= sleep.from || now < sleep.to;
}
