/**
 * La sourdine des alertes : une alerte, ou toutes (`*`), réduite au silence jusqu'à une heure donnée.
 * Elle reste listée dans la carte Alertes, en gris ; elle ne monte plus en bandeau et ne part plus en
 * notification. Elle s'arrête d'elle-même.
 * @typedef {{ all?: number, ids?: Record<string, number> }} Mutes Les fins, en millisecondes.
 */

/** Au-delà d'une semaine, une sourdine serait un oubli. */
export const MAX_MUTE_MS = 7 * 24 * 3600 * 1000;

/**
 * Les alertes, celles en sourdine marquées `muted` (sa fin) ; une sourdine passée ne compte plus.
 * @template {{ id: string }} A
 * @param {A[]} alerts
 * @param {Mutes} mutes
 * @param {number} now
 * @returns {(A & { muted?: number })[]}
 */
export function muteAlerts(alerts, mutes, now) {
	const live = (/** @type {number | undefined} */ until) => (until && until > now ? until : 0);
	const all = live(mutes.all);
	return alerts.map((alert) => {
		const until = Math.max(all, live(mutes.ids?.[alert.id]));
		return until ? { ...alert, muted: until } : alert;
	});
}

/**
 * Pose une sourdine (`until`), ou la retire (`null`) ; `*` vise toutes les alertes, et sa levée lève
 * aussi celles de chaque alerte. Ce qui a expiré disparaît au passage.
 * @param {Mutes} mutes
 * @param {string} id
 * @param {number | null} until
 * @param {number} now
 * @returns {Mutes}
 */
export function setMute(mutes, id, until, now) {
	const ids = Object.fromEntries(
		Object.entries(mutes.ids ?? {}).filter(([other, end]) => end > now && other !== id)
	);
	let all = mutes.all && mutes.all > now ? mutes.all : undefined;
	if (id === '*') {
		all = until ?? undefined;
		if (!until) for (const key of Object.keys(ids)) delete ids[key];
	} else if (until) ids[id] = until;
	return { ...(all ? { all } : {}), ids };
}

/** Les durées proposées ; « demain 8 h » se compte à l'heure de ce navigateur. */
export const MUTE_DURATIONS = /** @type {const} */ ([
	['30 MIN', 30],
	['1 H', 60],
	['4 H', 240],
	['JUSQU’À DEMAIN 8 H', 'morning']
]);

/** La fin d'une sourdine choisie. @param {number | 'morning'} choice */
export function muteUntil(choice) {
	if (choice !== 'morning') return Date.now() + choice * 60_000;
	const morning = new Date();
	morning.setDate(morning.getDate() + 1);
	morning.setHours(8, 0, 0, 0);
	return morning.getTime();
}

/** « 14:30 », ou « mar. 08:00 » un autre jour. @param {number} at */
export function muteEnd(at) {
	const day = new Date(at).toDateString() !== new Date().toDateString();
	return new Date(at).toLocaleTimeString(undefined, {
		...(day ? { weekday: 'short' } : {}),
		hour: '2-digit',
		minute: '2-digit'
	});
}
