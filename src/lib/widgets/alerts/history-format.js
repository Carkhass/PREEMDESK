/** Le mot de chaque événement du journal des alertes. @type {Record<string, string>} */
export const EVENT_WORDS = { open: 'NÉE', worse: 'AGGRAVÉE', resolved: 'RÉTABLIE' };

/**
 * « 14:30 », ou « 12/11 14:30 » un autre jour, à l'heure du navigateur.
 * @param {number} at
 * @param {Date} [now]
 */
export function eventTime(at, now = new Date()) {
	const date = new Date(at);
	const today = date.toDateString() === now.toDateString();
	return date.toLocaleString(undefined, {
		...(today ? {} : { day: '2-digit', month: '2-digit' }),
		hour: '2-digit',
		minute: '2-digit'
	});
}

/**
 * « 12 min », « 3 h 05 », « 2 j ».
 * @param {number} ms
 */
export function lasted(ms) {
	const minutes = Math.round(ms / 60_000);
	if (minutes < 60) return `${Math.max(1, minutes)} min`;
	if (minutes < 48 * 60) {
		return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;
	}
	return `${Math.round(minutes / 1440)} j`;
}
