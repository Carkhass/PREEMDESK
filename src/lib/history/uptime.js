/**
 * La disponibilité, relevée par Preemdesk : chaque tuile de Services et chaque invité Proxmox, toutes les
 * 30 s, dans un historique à soi (`archive.js`). Trois mesures à 0 ou 1 : en panne, dégradé, en
 * maintenance ; leur moyenne sur une tranche est la part du temps passée dans cet état. Une tranche sans
 * relevé est un temps où Preemdesk ne regardait pas : ni panne ni marche, inconnu.
 *
 * Les maintenances (`maintenance:` du YAML) : une plage ponctuelle (`from`, `to`) ou un créneau de la
 * semaine (`days`, `hours`). Pendant elles, les services qu'elles nomment (tous, sans liste) ne comptent
 * pas dans la dispo et leurs alertes se taisent.
 */
import { locale } from '#lib/i18n/t.js';
import { hoursRange, isAsleep } from '#lib/kiosk.js';
import { clusterGuests } from '#lib/providers/cluster.js';

export const UPTIME_MEASURES = ['down', 'warn', 'maint'];
export const UPTIME_DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
/** Les durées de la vue détaillée et du résumé, en heures. */
export const UPTIME_RANGES = /** @type {const} */ ({
	'24h': 24,
	'7d': 168,
	'30d': 720,
	'1y': 8760
});

/**
 * @typedef {{ name?: string, services?: string[], from?: string, to?: string, days?: string[], hours?: string }} Maintenance
 * @typedef {{ id: string, name: string, kind: 'service' | 'guest', state: 'up' | 'warn' | 'down' }} UptimeItem
 */

/** Sans espaces, tirets ni casse : « Home Assistant » et `home-assistant` se retrouvent. @param {unknown} text */
export const compactName = (text) =>
	String(text ?? '')
		.toLowerCase()
		.replace(/[^a-z0-9]/g, '');

/**
 * Une date du YAML, à l'heure du conteneur : `2026-11-30 02:00`. `null` si elle ne se lit pas.
 * @param {unknown} text
 */
export function parseWhen(text) {
	const match = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?$/.exec(
		String(text ?? '').trim()
	);
	if (!match) return null;
	const [, y, mo, d, h = '0', mi = '0'] = match;
	const date = new Date(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi));
	return Number.isNaN(date.getTime()) ? null : date.getTime();
}

/**
 * Vrai si la maintenance a cours à cet instant.
 * @param {Maintenance} window
 * @param {Date} date
 */
export function isActive(window, date) {
	if (window.from || window.to) {
		const from = parseWhen(window.from) ?? -Infinity;
		const to = parseWhen(window.to) ?? Infinity;
		return date.getTime() >= from && date.getTime() < to;
	}
	if (!window.days && !window.hours) return false;
	// Un créneau qui passe minuit (23-2) compte pour le jour où il commence.
	const range = window.hours ? hoursRange(window.hours) : null;
	if (window.hours && !range) return false;
	const inHours = !range || isAsleep(range, date);
	if (!inHours) return false;
	if (!window.days?.length) return true;
	let day = date.getDay();
	if (range && range.from > range.to && date.getHours() * 60 + date.getMinutes() < range.to) {
		day = (day + 6) % 7;
	}
	return window.days.map((name) => name.toLowerCase()).includes(UPTIME_DAYS[day]);
}

/**
 * La maintenance en cours qui couvre l'un de ces noms, ou `null`. Une maintenance sans `services`
 * couvre tout.
 * @param {Maintenance[] | undefined} windows
 * @param {string[]} names Le nom d'une tuile ou d'un invité, d'une source…
 * @param {Date} date
 */
export function maintenanceOf(windows, names, date) {
	const wanted = names.map(compactName).filter(Boolean);
	return (
		(windows ?? []).find(
			(window) =>
				isActive(window, date) &&
				(!window.services?.length ||
					window.services.some((name) => wanted.includes(compactName(name))))
		) ?? null
	);
}

/**
 * Ce que Preemdesk surveille : les tuiles de Services (éteinte = en panne, orange = dégradée, une alerte
 * de sa source comprise) et les invités Proxmox (arrêté = en panne), sauf ceux que la topologie dit
 * éteints exprès ou non surveillés.
 * @param {any[] | undefined} services Les tuiles de la carte Services.
 * @param {{ source: string, cluster?: import('#lib/providers/cluster.js').Cluster | null, guests: any[] }[]} guests
 * Les invités de chaque source Proxmox ; ceux d'un cluster déclaré plusieurs fois ne comptent qu'une, sous sa
 * première source. Tant qu'elle n'est pas sûre, rien : mieux vaut un trou qu'un historique au mauvais nom.
 * @param {{ unwatched?: string[], switchedOff?: string[], nodes?: any[] }} [topology]
 * @returns {UptimeItem[]}
 */
export function uptimeItems(services, guests, topology = {}) {
	const rawSkip = [...(topology.unwatched ?? []), ...(topology.switchedOff ?? [])];
	const nodes = topology.nodes ?? [];
	const skip = new Set(
		rawSkip.flatMap((id) => {
			const node = nodes.find((item) => item?.id === id);
			const extra = [node?.guest, node?.status, node?.name].filter(Boolean).map(String);
			return [id, ...extra];
		})
	);
	/** @type {UptimeItem[]} */
	const items = (services ?? [])
		// Sans relevé (unknown), sur un raté à confirmer (doubt) ou éteinte avec sa source (stopped), la tuile ne
		// dit rien sur la disponibilité.
		.filter(
			(tile) =>
				tile?.name &&
				!tile.doubt &&
				['up', 'warn', 'off'].includes(tile.state) &&
				!skip.has(tile.name) &&
				!skip.has(`service:${tile.name}`)
		)
		.map((tile) => ({
			id: `service-${compactName(tile.name)}`,
			name: tile.name,
			kind: 'service',
			state: tile.state === 'off' ? 'down' : tile.state === 'warn' ? 'warn' : 'up'
		}));
	for (const { guest, first, sure } of clusterGuests(guests)) {
		if (
			!sure ||
			!guest?.id ||
			skip.has(String(guest.id)) ||
			skip.has(`guest:${guest.id}`) ||
			skip.has(guest.name) ||
			skip.has(`guest:${guest.name}`)
		) {
			continue;
		}
		items.push({
			id: `guest-${compactName(first)}-${guest.id}`,
			name: guest.name ?? String(guest.id),
			kind: 'guest',
			state: guest.status === 'running' ? 'up' : guest.status === 'paused' ? 'warn' : 'down'
		});
	}
	return items;
}

/**
 * Le relevé d'un instant : en maintenance, ni panne ni dégradation ne comptent.
 * @param {UptimeItem['state']} state
 * @param {boolean} maintenance
 */
export const uptimeSample = (state, maintenance) =>
	maintenance
		? { down: 0, warn: 0, maint: 1 }
		: { down: state === 'down' ? 1 : 0, warn: state === 'warn' ? 1 : 0, maint: 0 };

/**
 * La disponibilité d'une durée, en pourcentage : le temps hors panne sur le temps surveillé, maintenance
 * mise à part. `null` sans aucun temps surveillé.
 * @param {{ down: number, warn: number, maint: number, known: number }} mean Les moyennes des tranches
 *   relevées, et leur nombre.
 */
export function availability(mean) {
	const watched = mean.known * (1 - mean.maint);
	if (!mean.known || watched <= 0) return null;
	return Math.max(0, Math.min(100, (1 - mean.down / (1 - mean.maint)) * 100));
}

/**
 * Quand finit la maintenance en cours : la fin de sa plage, ou celle de son créneau du jour ; `null`
 * pour une plage sans fin.
 * @param {Maintenance} window
 * @param {Date} date
 * @returns {number | null}
 */
export function maintenanceEnd(window, date) {
	if (window.from || window.to) return parseWhen(window.to);
	const range = window.hours ? hoursRange(window.hours) : null;
	const end = new Date(date);
	if (!range) {
		end.setHours(24, 0, 0, 0);
		return end.getTime();
	}
	end.setHours(Math.floor(range.to / 60), range.to % 60, 0, 0);
	if (end.getTime() <= date.getTime()) end.setDate(end.getDate() + 1);
	return end.getTime();
}

/**
 * Les alertes couvertes par une maintenance en cours passent en sourdine jusqu'à sa fin, marquées de
 * son nom (`maintenance`) et sa fin (`maintenanceEnd`, 0 sans fin) : ni bandeau, ni notification, ni
 * journal. Sans fin, la sourdine court d'heure en heure, renouvelée à chaque lecture. Une alerte se reconnaît par son service ou son nom
 * (`service:Plex`, `source:radarr`).
 * @template {{ id: string, service?: string, muted?: number }} A
 * @param {A[]} alerts
 * @param {Maintenance[] | undefined} windows
 * @param {number} now
 * @returns {(A & { maintenance?: string, maintenanceEnd?: number, muted?: number })[]}
 */
export function maintainAlerts(alerts, windows, now) {
	if (!windows?.length) return alerts;
	const date = new Date(now);
	return alerts.map((alert) => {
		const names = [alert.id.split(':').slice(1).join(':'), alert.service ?? ''];
		const window = maintenanceOf(windows, names, date);
		if (!window) return alert;
		const until = maintenanceEnd(window, date);
		return {
			...alert,
			muted: Math.max(alert.muted ?? 0, until ?? now + 3_600_000),
			maintenance: window.name ?? 'maintenance',
			maintenanceEnd: until ?? 0
		};
	});
}

/**
 * @typedef {{ down: number, warn: number, maint: number } | null} UptimeBar
 */

/**
 * Une bande pour tout ce qui est surveillé : à chaque tranche, le pire état d'un élément.
 * @param {{ bars: UptimeBar[] }[]} items
 * @returns {UptimeBar[]}
 */
export function combineBars(items) {
	const length = Math.max(0, ...items.map((item) => item.bars.length));
	return Array.from({ length }, (_, i) => {
		const known = /** @type {NonNullable<UptimeBar>[]} */ (
			items.map((item) => item.bars[i]).filter(Boolean)
		);
		if (!known.length) return null;
		return {
			down: Math.max(...known.map((bar) => bar.down)),
			warn: Math.max(...known.map((bar) => bar.warn)),
			maint: Math.min(...known.map((bar) => bar.maint))
		};
	});
}

/**
 * La disponibilité moyenne de ce qui a été surveillé, `null` sinon.
 * @param {{ availability: number | null }[]} items
 */
export function overallAvailability(items) {
	const rates = items.map((item) => item.availability).filter((rate) => rate !== null);
	return rates.length ? rates.reduce((a, b) => a + b, 0) / rates.length : null;
}

/**
 * Un taux lisible : « 99,95 % », « 100 % », « — » sans mesure.
 * @param {number | null} rate
 */
export function formatRate(rate) {
	if (rate === null) return '—';
	if (rate >= 99.995) return '100 %';
	return `${(rate >= 99 ? Math.floor(rate * 100) / 100 : Math.floor(rate * 10) / 10).toLocaleString(locale())} %`;
}
