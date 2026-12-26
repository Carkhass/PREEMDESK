import { t } from '#lib/i18n/t.js';

/**
 * Un agenda au format iCal (Google, Nextcloud, Proton, Outlook, Fastmail…), lu par son adresse : les
 * événements des jours qui viennent, pour la carte Calendrier, à côté des sorties de Sonarr et Radarr.
 * Une heure écrite avec son fuseau (`TZID`) se lit telle quelle ; une heure UTC (`Z`), dans le fuseau du
 * conteneur (`TZ`).
 */

const MAX_STEPS = 5000;
const STEP = /** @type {const} */ ({
	DAILY: 'day',
	WEEKLY: 'week',
	MONTHLY: 'month',
	YEARLY: 'year'
});

/**
 * Les lignes du fichier, repliées remises bout à bout (RFC 5545 : une ligne qui commence par une espace
 * continue la précédente).
 * @param {string} text
 */
const unfold = (text) => text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/);

/** @param {string} value */
const unescape = (value) =>
	value
		.replace(/\\n/gi, ' ')
		.replace(/\\([,;\\])/g, '$1')
		.trim();

/**
 * `20261127`, `20261127T093000`, `20261127T083000Z` → une date, et si l'heure compte.
 * @param {string} value
 * @returns {{ date: Date, timed: boolean } | null}
 */
export function icalDate(value) {
	const match = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(value.trim());
	if (!match) return null;
	const [, y, mo, d, h, mi, s, utc] = match;
	const parts = /** @type {const} */ ([Number(y), Number(mo) - 1, Number(d)]);
	if (!h) return { date: new Date(...parts), timed: false };
	const date = utc
		? new Date(Date.UTC(...parts, Number(h), Number(mi), Number(s ?? 0)))
		: new Date(...parts, Number(h), Number(mi), Number(s ?? 0));
	return Number.isNaN(date.getTime()) ? null : { date, timed: true };
}

/**
 * @param {Date} date
 * @param {'day' | 'week' | 'month' | 'year'} unit
 * @param {number} count
 */
function shift(date, unit, count) {
	const next = new Date(date);
	if (unit === 'day') next.setDate(next.getDate() + count);
	else if (unit === 'week') next.setDate(next.getDate() + 7 * count);
	else if (unit === 'month') next.setMonth(next.getMonth() + count);
	else next.setFullYear(next.getFullYear() + count);
	return next;
}

/**
 * Les événements d'un fichier iCal entre `from` et `to`, répétitions comprises.
 * shortcut: RRULE ne suit que FREQ, INTERVAL, COUNT et UNTIL (pas BYDAY, BYMONTHDAY ni EXDATE) : une
 * réunion « le lundi et le jeudi » ne revient que le jour de sa première date ; à reprendre si on le demande.
 * @param {string} text
 * @param {Date} from
 * @param {Date} to
 * @returns {{ date: Date, timed: boolean, title: string }[]}
 */
export function parseIcal(text, from, to) {
	/** @type {{ date: Date, timed: boolean, title: string }[]} */
	const events = [];
	/** @type {Record<string, string> | null} */
	let event = null;
	for (const line of unfold(String(text ?? ''))) {
		if (line === 'BEGIN:VEVENT') event = {};
		else if (line === 'END:VEVENT' && event) {
			const start = icalDate(event.DTSTART ?? '');
			if (start && event.STATUS !== 'CANCELLED') {
				const title = unescape(event.SUMMARY ?? '') || t('Sans titre');
				const rule = Object.fromEntries(
					(event.RRULE ?? '').split(';').map((part) => part.split('='))
				);
				const unit = STEP[/** @type {keyof typeof STEP} */ (rule.FREQ)];
				const interval = Math.max(1, Number(rule.INTERVAL) || 1);
				const count = Number(rule.COUNT) || Infinity;
				const until = rule.UNTIL ? icalDate(rule.UNTIL)?.date : null;
				let date = start.date;
				for (let i = 0; i < Math.min(count, unit ? MAX_STEPS : 1); i += 1) {
					if (date > to || (until && date > until)) break;
					if (date >= from) events.push({ date, timed: start.timed, title });
					if (!unit) break;
					date = shift(start.date, unit, interval * (i + 1));
				}
			}
			event = null;
		} else if (event) {
			// `DTSTART;TZID=Europe/Paris:20261127T093000` : le nom avant ses paramètres.
			const colon = line.indexOf(':');
			if (colon > 0)
				event[line.slice(0, colon).split(';')[0].toUpperCase()] = line.slice(colon + 1);
		}
	}
	return events;
}

/**
 * @param {{ name: string, config: { url: string, insecure?: boolean } }[]} calendars
 * @param {typeof import('./http.server.js').request} request
 * @param {number} days
 */
export function createIcal(calendars, request, days) {
	return async () => {
		const now = new Date();
		const from = new Date(now.getFullYear(), now.getMonth(), now.getDate());
		const to = new Date(from.getTime() + days * 86400000);
		const lists = await Promise.all(
			calendars.map(async ({ name, config }) => {
				const url = config.url.replace(/^webcal:/i, 'https:');
				const { status, body } = await request(url, { insecure: config.insecure }).catch(() => ({
					status: 0,
					body: ''
				}));
				if (status !== 200) return [];
				return parseIcal(body, from, to).map((event) => ({
					date: event.date,
					title: event.title,
					source: event.timed
						? `${name} · ${String(event.date.getHours()).padStart(2, '0')}:${String(event.date.getMinutes()).padStart(2, '0')}`
						: name
				}));
			})
		);
		return lists.flat();
	};
}
