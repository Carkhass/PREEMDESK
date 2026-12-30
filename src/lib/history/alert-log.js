import { notifyChanges } from '#lib/notify/notify.js';

/**
 * Le journal des alertes : ce qui naît, s'aggrave et se rétablit, gardé un an. Il suit les alertes
 * comme les notifications (`notifyChanges`) : une alerte d'information ou en sourdine (maintenance
 * comprise) n'y entre pas.
 *
 * @typedef {{ t: number, kind: 'open' | 'worse' | 'resolved', id: string, title: string, severity: string, meta?: string, durationMs?: number, private?: boolean }} LogEvent
 * @typedef {{ open: Record<string, import('#lib/notify/notify.js').Known>, events: LogEvent[] }} AlertLog
 */

export const LOG_KEEP_MS = 366 * 24 * 3600 * 1000;
/** Une alerte qui clignote toute l'année ne doit pas faire grossir le fichier sans fin. */
export const LOG_MAX = 5000;

/** @returns {AlertLog} */
export const emptyLog = () => ({ open: {}, events: [] });

/**
 * Un journal relu de son fichier, ou vide s'il n'a pas la forme attendue.
 * @param {any} saved
 * @returns {AlertLog}
 */
export function restoreLog(saved) {
	if (!saved || typeof saved !== 'object' || !Array.isArray(saved.events)) return emptyLog();
	return {
		open: saved.open && typeof saved.open === 'object' ? saved.open : {},
		events: saved.events.filter(
			(/** @type {any} */ event) =>
				event && typeof event.t === 'number' && typeof event.id === 'string'
		)
	};
}

/**
 * Le journal après un relevé des alertes.
 * @param {AlertLog} log
 * @param {import('#lib/notify/notify.js').Alert[]} alerts
 * @param {number} now
 * @returns {{ log: AlertLog, changed: boolean }}
 */
export function logAlerts(log, alerts, now) {
	const { opened, resolved, next } = notifyChanges(log.open, alerts, now);
	/** @type {LogEvent[]} */
	const added = [
		...opened.map((item) => ({
			t: now,
			kind: /** @type {'worse' | 'open'} */ (item.worse ? 'worse' : 'open'),
			id: item.id,
			title: item.title,
			severity: item.severity,
			...(item.meta ? { meta: item.meta } : {}),
			...(item.private ? { private: true } : {})
		})),
		...resolved.map((item) => ({
			t: now,
			kind: /** @type {const} */ ('resolved'),
			id: item.id,
			title: item.title,
			severity: item.severity,
			durationMs: item.durationMs,
			...(item.private ? { private: true } : {})
		}))
	];
	const events = [...log.events, ...added].filter((event) => event.t > now - LOG_KEEP_MS);
	const changed =
		added.length > 0 ||
		events.length !== log.events.length ||
		JSON.stringify(next) !== JSON.stringify(log.open);
	return { log: { open: next, events: events.slice(-LOG_MAX) }, changed };
}
