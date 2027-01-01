import { t } from '#lib/i18n/t.js';
import { readFileSync, renameSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { getConfig } from '#lib/config/load.server.js';
import { boxAt, openBox, watchIncidents } from '#lib/blackbox/blackbox.server.js';
import { clusterOf, fetchWidget, sourceNames } from '#lib/providers/index.server.js';
import { emptyLog, logAlerts, restoreLog } from './alert-log.js';
import { HISTORY_DIR, archiveOf, saveHistory } from './recorder.server.js';
import {
	UPTIME_MEASURES,
	availability,
	compactName,
	isActive,
	maintenanceOf,
	uptimeItems,
	uptimeSample
} from './uptime.js';

/** Le rythme des pings, à peu près : une coupure d'une minute se voit. */
const TICK_MS = 30_000;
/** Au démarrage, les sources se réveillent : le premier relevé attend un peu. */
const FIRST_TICK_MS = 40_000;
const LOG_PATH = join(HISTORY_DIR, 'alerts.json');

/**
 * Sur `globalThis` : le rechargement à chaud de Vite ne doit pas lancer deux veilles.
 * @type {{ __preemdeskUptime?: { timer?: ReturnType<typeof setTimeout>, log: import('./alert-log.js').AlertLog | null, items: Map<string, import('./uptime.js').UptimeItem> } }}
 */
const holder = /** @type {any} */ (globalThis);

function store() {
	holder.__preemdeskUptime ??= { log: null, items: new Map() };
	return holder.__preemdeskUptime;
}

function readLog() {
	try {
		return restoreLog(JSON.parse(readFileSync(LOG_PATH, 'utf8')));
	} catch {
		return emptyLog();
	}
}

/** @param {import('./alert-log.js').AlertLog} log */
function writeLog(log) {
	try {
		mkdirSync(HISTORY_DIR, { recursive: true });
		writeFileSync(`${LOG_PATH}.tmp`, JSON.stringify(log));
		renameSync(`${LOG_PATH}.tmp`, LOG_PATH);
	} catch (error) {
		console.error(
			t('[preemdesk] journal des alertes non écrit ({error})', {
				error: error instanceof Error ? error.message : error
			})
		);
	}
}

/**
 * Une source reconnue dans un cluster en cours de route : ses invités sont suivis sous la première, ceux qu'elle
 * avait à son nom ne restent pas figés sur leur dernier état. Leur fichier demeure, sans que rien ne le lise.
 * @param {{ source: string, cluster: import('#lib/providers/cluster.js').Cluster | null }[]} reads
 */
function forgetTwins(reads) {
	const { items } = store();
	for (const { source, cluster } of reads) {
		if (!cluster || cluster.first === source) continue;
		const prefix = `guest-${compactName(source)}-`;
		for (const id of items.keys()) if (id.startsWith(prefix)) items.delete(id);
	}
}

/** Ce que Preemdesk surveille en ce moment, tiles et invités ; rien sur des données factices. */
async function currentItems() {
	const [services, ...guestLists] = await Promise.all([
		fetchWidget('services').catch(() => null),
		...sourceNames('proxmox').map(async (name) => {
			const result = await fetchWidget(`guests@${name}`).catch(() => null);
			return result?.source === 'live' && Array.isArray(result.data?.guests)
				? { ...result.data, source: name }
				: null;
		})
	]);
	const tiles = services?.source === 'live' ? services.data?.services : undefined;
	// Après toutes les lectures : la dernière lue peut dire à qui sont les invités de la première.
	const guests = guestLists.flatMap((read) =>
		read ? [{ ...read, cluster: clusterOf(read.source) }] : []
	);
	forgetTwins(guests);
	if (!tiles && !guests.length) return null;
	return uptimeItems(tiles, guests, getConfig().config.topology ?? {});
}

/** Un relevé : la dispo de chaque tuile et invité, puis le journal des alertes. */
async function tick() {
	const state = store();
	const now = Date.now();
	const items = await currentItems();
	const windows = getConfig().config.maintenance;
	if (items) {
		for (const item of items) {
			const archive = archiveOf(`uptime-${item.id}`, UPTIME_MEASURES);
			archive.describe({ name: item.name, note: item.kind });
			const maintenance = !!maintenanceOf(windows, [item.name], new Date(now));
			archive.add(Math.floor(now / 1000), uptimeSample(item.state, maintenance));
			state.items.set(item.id, item);
		}
	}
	const result = await fetchWidget('alerts').catch(() => null);
	// Données factices (démo) ou relevé tombé : rien à noter, et surtout pas « tout est rétabli ».
	if (result?.source !== 'live' || !Array.isArray(result.data?.alerts)) return;
	const { log, changed } = logAlerts((state.log ??= readLog()), result.data.alerts, now);
	state.log = log;
	if (changed) writeLog(log);
	// La boîte noire : ce qui vient de naître, ce qui vient de se rétablir.
	const fresh = log.events.filter((event) => event.t === now && event.kind === 'open');
	await watchIncidents({
		alerts: result.data.alerts,
		born: fresh.map((event) => event.id),
		active: new Set(Object.keys(log.open)),
		now
	});
}

/**
 * Une capture de la boîte noire, avec les retours de la même alerte au journal.
 * @param {string} id
 * @param {boolean} locked
 */
export const readBlackbox = (id, locked) => openBox(id, (store().log ??= readLog()).events, locked);

/** Le journal des alertes : naissances, aggravations, rétablissements. */
export const alertEvents = () => (store().log ??= readLog()).events;

/** Lance immédiatement un cycle d'alertes + boîte noire (utilisé après un webhook critique). */
export const syncAlertTick = () => tick();

/**
 * Lance la veille, une seule fois. Les historiques s'écrivent avec les autres (`saveHistory`, toutes les
 * 5 min) ; un arrêt propre les écrit aussi.
 */
export function startUptime() {
	const state = store();
	if (state.timer) return;
	const loop = async () => {
		try {
			await tick();
		} catch (error) {
			console.error(`[preemdesk] dispo : ${error instanceof Error ? error.message : error}`);
		}
		state.timer = setTimeout(loop, TICK_MS);
		state.timer.unref?.();
	};
	state.timer = setTimeout(loop, FIRST_TICK_MS);
	state.timer.unref?.();
	process.once(/** @type {any} */ ('sveltekit:shutdown'), saveHistory);
}

/**
 * La dispo de chaque tuile et invité entre deux heures, pour le bilan du mois : ceux que la veille connaît.
 * @param {number} start
 * @param {number} end
 */
export async function uptimeBetween(start, end) {
	const state = store();
	if (!state.items.size)
		for (const item of (await currentItems()) ?? []) state.items.set(item.id, item);
	const hours = (end - start) / 3_600_000;
	const last = Math.floor(end / 1000);
	return [...state.items.values()].map((item) => ({
		name: item.name,
		// Une seconde avant la fin : la tranche du début du mois compte, celle qui commence à sa fin non.
		availability: availability(
			/** @type {any} */ (
				archiveOf(`uptime-${item.id}`, UPTIME_MEASURES).mean(hours, last - 1, last)
			)
		)
	}));
}

/**
 * La dispo de chaque tuile et invité sur une durée, et le journal des alertes de cette durée.
 * @param {number} hours
 * @param {boolean} [boxes] Nommer les captures : du réseau local seulement.
 * @param {'lan' | 'outside'} [zone] Hors LAN, les alertes de dépôts privés disparaissent du journal et du total.
 */
export async function readUptime(hours, boxes = false, zone = 'lan') {
	const state = store();
	const now = Math.floor(Date.now() / 1000);
	// Avant le premier relevé de la veille (page ouverte au démarrage), la liste du moment.
	if (!state.items.size)
		for (const item of (await currentItems()) ?? []) state.items.set(item.id, item);
	const items = [...state.items.values()].map((item) => {
		const archive = archiveOf(`uptime-${item.id}`, UPTIME_MEASURES);
		const { times, down, warn, maint } = archive.series(hours, now);
		const mean = archive.mean(hours, now);
		return {
			id: item.id,
			name: item.name,
			kind: item.kind,
			state: item.state,
			availability: availability(/** @type {any} */ (mean)),
			since: archive.since(),
			bars: times.map((t, i) =>
				down[i] === null ? null : { down: down[i], warn: warn[i], maint: maint[i] }
			)
		};
	});
	const log = (state.log ??= readLog());
	const after = (now - hours * 3600) * 1000;
	// Les maintenances en cours, par leur nom.
	const maintenance = (getConfig().config.maintenance ?? [])
		.filter((/** @type {any} */ window) => isActive(window, new Date()))
		.map((/** @type {any} */ window) => window.name ?? 'maintenance');
	return {
		hours,
		// La fin de la dernière barre : les tranches se comptent à rebours depuis elle.
		now: now * 1000,
		items,
		// Ceux qui ont leur capture la nomment : la ligne ouvre sa boîte noire.
		events: log.events
			.filter((event) => event.t > after && (zone === 'lan' || event.private !== true))
			.map((event) => {
				const box = boxes && event.kind === 'open' ? boxAt(event.id, event.t) : undefined;
				return box ? { ...event, box } : event;
			})
			.reverse(),
		open: Object.values(log.open).filter((item) => zone === 'lan' || item?.private !== true).length,
		maintenance
	};
}
