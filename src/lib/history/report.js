import { SIGNATURES } from '#lib/blackbox/signatures.js';
import { elapsedLabel } from '#lib/freshness.js';
import { language, locale, t } from '#lib/i18n/t.js';
import { formatRate, overallAvailability } from './uptime.js';

/**
 * Le bilan d'une période (semaine, mois, trimestre, semestre, année) : la dispo, les pannes, le réseau et le
 * courant, les sauvegardes et le stockage, calculés par le code (`buildReport`), puis dits en texte (`reportText`)
 * pour les notifications et pour le modèle, qui ajoute son commentaire. Tout ici est pur ; `report.server.js`
 * relève, écrit et envoie.
 *
 * @typedef {'weekly' | 'monthly' | 'quarterly' | 'semiannual' | 'yearly'} ReportKind
 * @typedef {{ kind: ReportKind, label: string, title: string, short: string }} PeriodWords
 * @typedef {PeriodWords & { key: string, start: number, end: number }} Period
 * @typedef {{ id: string, title: string, severity: string, count: number, ms: number, ongoing: boolean }} Fault
 * @typedef {{ name: string, ms: number, jitter: number, loss: number }} Latency
 * @typedef {{ down: number, up: number, ping: number | null }} Speed
 * @typedef {{ source: string | null, type: string, level: string, text: string }} Stock
 * @typedef {{ items: { name: string, availability: number | null }[], events: import('./alert-log.js').LogEvent[], boxes: { t: number, signature: string | null }[], latency: Latency[], speed: Speed | null, stock: Stock[] }} Facts
 * @typedef {ReturnType<typeof buildReport> & { comment?: string | null, problem?: string }} Report
 */

/** Ce qui touche à la ligne et au courant : la box, l'onduleur, la latence, le débit. */
const NETWORK = /^(router|ups:|latency:|speedtest)/;
/** Au-delà, une liste du bilan dit « +N ». */
const SHOWN = 6;

/** Les rythmes du bilan, dans l'ordre du panneau ; `monthly` sans `reports:` dans le YAML. */
export const REPORT_KINDS = /** @type {const} */ ([
	'weekly',
	'monthly',
	'quarterly',
	'semiannual',
	'yearly'
]);
export const DEFAULT_REPORTS = /** @type {ReportKind[]} */ (['monthly']);
/** Les mois de chaque période, la semaine à part. */
const MONTHS = { monthly: 1, quarterly: 3, semiannual: 6, yearly: 12 };

/** @param {number} n */
const pad = (n) => String(n).padStart(2, '0');
/** « 1er », « 2e ». @param {number} n */
const nth = (n) => (n === 1 ? '1er' : `${n}e`);

/**
 * Ce que dit la clé d'une période : `2026-11-23` (la semaine de ce lundi), `2026-11`, `2026-Q4`, `2026-S2`, `2026`.
 * `null` pour une clé inconnue.
 * @param {string} key
 * @returns {PeriodWords | null}
 */
export function periodWords(key) {
	const loc = locale();
	const en = language() === 'en';
	const [, year, month, day] = key.match(/^(\d{4})-(\d{2})-(\d{2})$/) ?? [];
	if (day) {
		const date = new Date(Number(year), Number(month) - 1, Number(day));
		const longDate = date.toLocaleDateString(loc, {
			day: 'numeric',
			month: 'short',
			year: 'numeric'
		});
		const label = t('la semaine du {date}', { date: longDate });
		const short = date.toLocaleDateString(loc, { day: 'numeric', month: 'short' });
		return {
			kind: 'weekly',
			label,
			title: t('Bilan de {label}', { label }),
			short: `${en ? 'WK' : 'SEM.'} ${short}`.toUpperCase()
		};
	}
	const [, y, m] = key.match(/^(\d{4})-(\d{2})$/) ?? [];
	if (m) {
		const date = new Date(Number(y), Number(m) - 1, 1);
		const label = date.toLocaleDateString(loc, { month: 'long', year: 'numeric' });
		const short = date.toLocaleDateString(loc, { month: 'short', year: 'numeric' });
		return {
			kind: 'monthly',
			label,
			title: t('Bilan de {label}', { label }),
			short: short.toUpperCase()
		};
	}
	const [, qy, part, n] = key.match(/^(\d{4})-([QS])([1-4])$/) ?? [];
	if (part === 'Q' || (part === 'S' && Number(n) <= 2)) {
		if (en) {
			const unit = part === 'Q' ? `Q${n}` : `H${n}`;
			const label = `${unit} ${qy}`;
			return {
				kind: part === 'Q' ? 'quarterly' : 'semiannual',
				label,
				title: `${label} report`,
				short: label
			};
		}
		const label = `${nth(Number(n))} ${part === 'Q' ? 'trimestre' : 'semestre'} ${qy}`;
		return {
			kind: part === 'Q' ? 'quarterly' : 'semiannual',
			label: `le ${label}`,
			title: `Bilan du ${label}`,
			short: `${part === 'Q' ? 'T' : 'S'}${n} ${qy}`
		};
	}
	if (/^\d{4}$/.test(key))
		return {
			kind: 'yearly',
			label: t('l’année {year}', { year: key }),
			title: t('Bilan de l’année {year}', { year: key }),
			short: key
		};
	return null;
}

/**
 * La période d'il y a `back` périodes, à l'heure du serveur ; `back = 0` : celle en cours. La semaine part du lundi.
 * @param {ReportKind} kind
 * @param {number} now
 * @param {number} [back]
 * @returns {Period}
 */
export function periodOf(kind, now, back = 1) {
	const date = new Date(now);
	let start;
	let end;
	let key;
	if (kind === 'weekly') {
		const monday = date.getDate() - ((date.getDay() + 6) % 7) - 7 * back;
		start = new Date(date.getFullYear(), date.getMonth(), monday);
		end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7);
		key = `${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}`;
	} else {
		const size = MONTHS[kind];
		start = new Date(
			date.getFullYear(),
			Math.floor(date.getMonth() / size) * size - size * back,
			1
		);
		end = new Date(start.getFullYear(), start.getMonth() + size, 1);
		const year = start.getFullYear();
		const index = start.getMonth() / size + 1;
		key =
			kind === 'monthly'
				? `${year}-${pad(index)}`
				: kind === 'quarterly'
					? `${year}-Q${index}`
					: kind === 'semiannual'
						? `${year}-S${index}`
						: `${year}`;
	}
	return {
		.../** @type {PeriodWords} */ (periodWords(key)),
		key,
		start: start.getTime(),
		end: end.getTime()
	};
}

/**
 * Les faits d'une période. Une panne compte à la période où elle naît ; sa durée court jusqu'à son rétablissement,
 * ou la fin de la période si elle dure encore.
 * @param {Period} period
 * @param {Facts} facts
 * @param {number} now
 */
export function buildReport(period, facts, now) {
	const { start, end } = period;
	const until = Math.min(end, now);
	/** @type {Map<string, Fault>} */
	const faults = new Map();
	for (const open of facts.events) {
		if (open.kind !== 'open' || open.t < start || open.t >= end) continue;
		const back = facts.events.find(
			(event) => event.kind === 'resolved' && event.id === open.id && event.t > open.t
		);
		const ongoing = !back || back.t >= until;
		const fault = faults.get(open.id) ?? {
			id: open.id,
			title: open.title,
			severity: 'warning',
			count: 0,
			ms: 0,
			ongoing: false
		};
		fault.count += 1;
		fault.ms += (ongoing ? until : back.t) - open.t;
		if (open.severity === 'critical') fault.severity = 'critical';
		fault.ongoing ||= ongoing;
		faults.set(open.id, fault);
	}
	const all = [...faults.values()].sort((a, b) => b.ms - a.ms || b.count - a.count);
	const rated = facts.items.filter((item) => item.availability !== null);
	/** @type {Map<string, number>} */
	const signatures = new Map();
	for (const box of facts.boxes)
		if (box.signature && box.t >= start && box.t < end)
			signatures.set(box.signature, (signatures.get(box.signature) ?? 0) + 1);
	const local = all.filter((fault) => !NETWORK.test(fault.id));
	return {
		key: period.key,
		kind: period.kind,
		label: period.label,
		title: period.title,
		start,
		end: until,
		at: now,
		availability: {
			overall: overallAvailability(rated),
			watched: rated.length,
			worst: rated
				.filter((item) => /** @type {number} */ (item.availability) < 99.995)
				.sort(
					(a, b) => /** @type {number} */ (a.availability) - /** @type {number} */ (b.availability)
				)
				.slice(0, 5)
		},
		faults: {
			count: local.reduce((sum, fault) => sum + fault.count, 0),
			critical: local
				.filter((fault) => fault.severity === 'critical')
				.reduce((sum, fault) => sum + fault.count, 0),
			list: local,
			signatures: [...signatures]
				.map(([id, count]) => ({
					name: SIGNATURES.find((one) => one.id === id)?.name ?? id,
					count
				}))
				.sort((a, b) => b.count - a.count)
		},
		network: {
			list: all.filter((fault) => NETWORK.test(fault.id)),
			latency: facts.latency,
			speed: facts.speed
		},
		stock: facts.stock
	};
}

/** « Sonarr hors ligne : 3 fois, 2 h 12 min (en cours) ». @param {Fault} fault */
export const faultLine = (fault) =>
	`${fault.title} : ${fault.count > 1 ? `${t('{n} fois', { n: fault.count })}, ` : ''}${elapsedLabel(fault.ms)}${fault.ongoing ? ` (${t('en cours')})` : ''}`;

/** @param {Fault[]} list */
const faultLines = (list) => [
	...list.slice(0, SHOWN).map((fault) => `- ${faultLine(fault)}`),
	...(list.length > SHOWN
		? [`- ${t({ one: '+{n} autre', other: '+{n} autres' }, { n: list.length - SHOWN })}`]
		: [])
];

/** « 12 ms, gigue 2 ms, pertes 0 % ». @param {Latency} one */
export const latencyLine = (one) =>
	t('{ms} ms, gigue {jitter} ms, pertes {loss} %', {
		ms: Math.round(one.ms),
		jitter: Math.round(one.jitter),
		loss: Math.round(one.loss * 10) / 10
	});

/** « 940 ↓ / 610 ↑ Mbit/s ». @param {Speed} speed */
export const speedLine = (speed) =>
	`${Math.round(speed.down)} ↓ / ${Math.round(speed.up)} ↑ Mbit/s`;

/**
 * Le bilan en texte brut : le corps des notifications, et ce que lit le modèle.
 * @param {Report} report
 */
export function reportText(report) {
	const { availability, faults, network, stock } = report;
	const lines = [
		availability.watched
			? t('Disponibilité : {rate} ({n} services et invités)', {
					rate: formatRate(availability.overall),
					n: availability.watched
				})
			: t('Disponibilité : non relevée'),
		...(availability.worst.length
			? [
					`${t('Les moins disponibles')} : ${availability.worst.map((item) => `${item.name} ${formatRate(item.availability)}`).join(', ')}`
				]
			: []),
		'',
		faults.count
			? `${t('Pannes')} : ${t({ one: '{n} alerte', other: '{n} alertes' }, { n: faults.count })}${faults.critical ? `, ${t({ one: 'dont {n} critique', other: 'dont {n} critiques' }, { n: faults.critical })}` : ''}`
			: t('Pannes : aucune'),
		...faultLines(faults.list),
		...(faults.signatures.length
			? [
					`${t('Causes reconnues')} : ${faults.signatures.map((one) => `${one.name}${one.count > 1 ? ` × ${one.count}` : ''}`).join(', ')}`
				]
			: []),
		'',
		network.list.length ? `${t('Réseau et courant')} :` : t('Réseau et courant : rien à signaler'),
		...faultLines(network.list),
		...network.latency.map((one) => `${t('Latence')} ${one.name} : ${latencyLine(one)}`),
		...(network.speed ? [`${t('Débit moyen des tests')} : ${speedLine(network.speed)}`] : []),
		...(stock.length
			? [
					'',
					`${t('Sauvegardes et stockage')} :`,
					...stock.map((one) => `- ${one.source ?? one.type} : ${one.text}`)
				]
			: [])
	];
	if (report.comment) lines.push('', `${t('Commentaire')} : ${report.comment}`);
	return lines.join('\n').trim();
}

/** Un bilan qui n'a rien vu (installation récente, démo) ne part pas. @param {Report} report */
export const reportIsEmpty = (report) =>
	!report.availability.watched &&
	!report.faults.count &&
	!report.network.list.length &&
	!report.network.latency.length &&
	!report.network.speed;
