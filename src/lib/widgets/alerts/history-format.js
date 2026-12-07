import { locale, t } from '#lib/i18n/t.js';

/** Le mot de chaque événement du journal des alertes. @type {Record<string, string>} */
export const EVENT_WORDS = {
	get open() {
		return t('NÉE');
	},
	get worse() {
		return t('AGGRAVÉE');
	},
	get resolved() {
		return t('RÉTABLIE');
	}
};

/**
 * « 14:30 », ou « 12/11 14:30 » un autre jour, à l'heure du navigateur.
 * @param {number} at
 * @param {Date} [now]
 */
export function eventTime(at, now = new Date()) {
	const date = new Date(at);
	const today = date.toDateString() === now.toDateString();
	return date.toLocaleString(locale(), {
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
	return t('{days} j', { days: Math.round(minutes / 1440) });
}

const HOUR = 3_600_000;

/**
 * La tranche de temps d'une barre : la durée découpée en `count` barres égales, jusqu'à `now`.
 * @param {number} index @param {number} count @param {number} hours @param {number} now En ms.
 */
export function barSpan(index, count, hours, now) {
	const step = (hours * HOUR) / count;
	const from = now - hours * HOUR + index * step;
	return { from, to: from + step };
}

/** « 15 min », « 1 h 45 », « 7 h 30 », « 3,8 j » : ce que couvre une barre. @param {number} ms */
export function stepWords(ms) {
	if (ms < HOUR) return `${Math.round(ms / 60_000)} min`;
	if (ms < 24 * HOUR) {
		const minutes = Math.round(ms / 60_000);
		const rest = minutes % 60;
		return `${Math.floor(minutes / 60)} h${rest ? ` ${String(rest).padStart(2, '0')}` : ''}`;
	}
	return t('{days} j', {
		days: (Math.round((ms / (24 * HOUR)) * 10) / 10).toLocaleString(locale())
	});
}

/**
 * Les repères de l'échelle de temps : toutes les 3 h sur 24 h, chaque jour sur 7 j, tous les 5 jours
 * sur 30 j, chaque mois sur un an ; `at` en ms, `left` en part de la largeur (0 à 1).
 * @param {number} hours @param {number} now En ms.
 * @returns {{ at: number, left: number, label: string }[]}
 */
export function timeTicks(hours, now) {
	const start = now - hours * HOUR;
	const date = new Date(start);
	/** @type {(d: Date) => void} */
	let next;
	/** @type {Intl.DateTimeFormatOptions} */
	let format;
	if (hours <= 24) {
		date.setMinutes(0, 0, 0);
		date.setHours(Math.ceil(date.getHours() / 3) * 3);
		next = (d) => d.setHours(d.getHours() + 3);
		format = { hour: '2-digit', minute: '2-digit' };
	} else if (hours <= 168) {
		date.setHours(24, 0, 0, 0);
		next = (d) => d.setDate(d.getDate() + 1);
		format = { weekday: 'short', day: 'numeric' };
	} else if (hours <= 720) {
		date.setHours(24, 0, 0, 0);
		next = (d) => d.setDate(d.getDate() + 5);
		format = { day: '2-digit', month: '2-digit' };
	} else {
		date.setHours(0, 0, 0, 0);
		date.setMonth(date.getMonth() + 1, 1);
		next = (d) => d.setMonth(d.getMonth() + 1);
		format = { month: 'short' };
	}
	const ticks = [];
	for (; date.getTime() < now; next(date)) {
		if (date.getTime() <= start) continue;
		ticks.push({
			at: date.getTime(),
			left: (date.getTime() - start) / (hours * HOUR),
			label: date.toLocaleString(locale(), format)
		});
	}
	return ticks;
}

/**
 * Une tranche en mots : « 14:15 – 14:30 », « 12/11 14:15 – 16:00 », « 12/11 – 15/11 ».
 * @param {{ from: number, to: number }} span @param {number} hours
 */
export function spanWords({ from, to }, hours) {
	const day = (/** @type {number} */ t) =>
		new Date(t).toLocaleString(locale(), { day: '2-digit', month: '2-digit' });
	const time = (/** @type {number} */ t) =>
		new Date(t).toLocaleString(locale(), { hour: '2-digit', minute: '2-digit' });
	if (hours > 720) return `${day(from)} – ${day(to)}`;
	const sameDay = new Date(from).toDateString() === new Date(to).toDateString();
	return `${hours > 24 ? `${day(from)} ` : ''}${time(from)} – ${sameDay ? '' : `${day(to)} `}${time(to)}`;
}

/**
 * L'état d'une barre, à son pire : en panne, dégradé, maintenance, en marche ; `none` sans relevé.
 * @param {{ down: number, warn: number, maint: number } | null | undefined} bar
 */
export const barState = (bar) =>
	!bar ? 'none' : bar.down > 0 ? 'down' : bar.warn > 0 ? 'warn' : bar.maint > 0 ? 'maint' : 'up';

/** @type {Record<string, string>} */
export const STATE_WORDS = {
	get up() {
		return t('en marche');
	},
	get warn() {
		return t('dégradé');
	},
	get down() {
		return t('en panne');
	},
	get maint() {
		return t('maintenance');
	},
	get none() {
		return t('non relevé');
	}
};
