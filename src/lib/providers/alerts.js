import { upsAlerts } from './nut.js';

const DEFAULT_DISK_PERCENT = 90;
const DEFAULT_DISK_CRITICAL_PERCENT = 97;
/** Une panne ne compte qu'après ce délai : une réponse perdue ne déclenche pas d'alarme. */
const CONFIRM_MS = 20000;

/** Gravité par défaut de chaque source. Le tag `severity` de la config la remplace. */
const DEFAULT_SEVERITY = {
	proxmox: 'critique',
	unraid: 'critique',
	portainer: 'critique',
	cloudflare: 'critique',
	adguard: 'alerte',
	pihole: 'alerte',
	qbittorrent: 'alerte',
	frigate: 'alerte',
	tautulli: 'alerte',
	jellyfin: 'alerte',
	nut: 'alerte'
};

/**
 * @typedef {'critique' | 'alerte' | 'info'} Severity
 * @typedef {{
 *   id: string,
 *   title: string,
 *   meta: string,
 *   severity: Severity,
 *   href?: string,
 *   service?: string,
 *   short?: string,
 *   flappy?: boolean,
 *   warn?: boolean
 * }} Alert
 */

/**
 * @param {string} source
 * @param {Record<string, any>} [providers] `providers` de la config.
 * @returns {Severity}
 */
export function severityOf(source, providers = {}) {
	return (
		providers[source]?.severity ??
		/** @type {Record<string, Severity>} */ (DEFAULT_SEVERITY)[source] ??
		'alerte'
	);
}

/**
 * Alerte des téléchargements bloqués. Elle vise un service : la carte de ce service la reflète.
 * @param {{ stuck: string[], stalledDays: number } | null | undefined} torrents
 */
export function stuckTorrentsAlert(torrents) {
	const stuck = torrents?.stuck ?? [];
	if (!stuck.length || !torrents) return null;
	const names = stuck.slice(0, 2).join(', ');
	return {
		title: `${stuck.length} téléchargement${stuck.length > 1 ? 's' : ''} bloqué${stuck.length > 1 ? 's' : ''} depuis plus de ${torrents.stalledDays} j`,
		meta: `qbittorrent · stalledDL · ${names}${stuck.length > 2 ? '…' : ''}`,
		service: 'qbit',
		short: `${stuck.length} bloqué${stuck.length > 1 ? 's' : ''}`
	};
}

/**
 * Alerte des conteneurs en panne. Elle vise aussi la carte du service Portainer.
 * @param {{ failing: { name: string, reason: string }[] } | null | undefined} containers
 */
export function containersAlert(containers) {
	const failing = containers?.failing ?? [];
	if (!failing.length) return null;
	return {
		title: `${failing.length} conteneur${failing.length > 1 ? 's' : ''} en panne`,
		meta: failing
			.slice(0, 2)
			.map(({ name, reason }) => `${name} : ${reason}`)
			.join(' · '),
		service: 'portainer',
		short: `${failing.length} en panne`
	};
}

/**
 * Signale dans les services les alertes qui les concernent. Un service en panne reste en panne.
 * @param {any[]} services
 * @param {{ service?: string, short?: string }[]} alerts
 */
export function applyAlertsToServices(services, alerts) {
	return services.map((service) => {
		const alert = alerts.find((a) => a.service && service.name.toLowerCase().includes(a.service));
		if (!alert || service.state === 'off') return service;
		return { ...service, state: 'warn', meta: alert.short ?? service.meta };
	});
}

/**
 * Évalue les règles d'alerte. Une source tombée crée elle-même une alerte, à sa gravité.
 * Le niveau `info` ne remonte jamais ici : il reste au journal.
 * @param {{
 *   services?: any[],
 *   volumes?: any[],
 *   metrics?: any[],
 *   checks?: any[],
 *   torrents?: any,
 *   containers?: any,
 *   ups?: any[],
 *   down?: { id: string, name: string }[]
 * }} state
 * @param {{ diskPercent?: number, diskCriticalPercent?: number, providers?: Record<string, any> }} [options]
 * @returns {Alert[]}
 */
export function buildAlerts(
	{ services, volumes, metrics, checks, torrents, containers, ups, down },
	options = {}
) {
	const diskPercent = options.diskPercent ?? DEFAULT_DISK_PERCENT;
	const diskCritical = options.diskCriticalPercent ?? DEFAULT_DISK_CRITICAL_PERCENT;
	const { providers } = options;
	/** @type {Alert[]} */
	const alerts = [];

	for (const service of services ?? []) {
		if (service.state === 'off') {
			alerts.push({
				id: `service:${service.name}`,
				title: `${service.name} ne répond plus`,
				meta: service.meta,
				href: service.href,
				severity: service.severity ?? 'alerte',
				flappy: true
			});
		} else if (service.state === 'warn') {
			// Répondre mal n'est pas être tombé : une alerte, jamais critique.
			alerts.push({
				id: `service:${service.name}`,
				title: `${service.name} répond mal`,
				meta: service.meta,
				href: service.href,
				severity: service.severity === 'info' ? 'info' : 'alerte',
				flappy: true,
				warn: true
			});
		}
	}

	const stuck = stuckTorrentsAlert(torrents);
	const docker = containersAlert(containers);
	if (stuck) {
		alerts.push({
			...stuck,
			id: 'torrents',
			warn: true,
			severity: severityOf('qbittorrent', providers),
			href: services?.find((service) => service.name.toLowerCase().includes(stuck.service))?.href
		});
	}
	if (docker) {
		alerts.push({
			...docker,
			id: 'containers',
			severity: severityOf('portainer', providers),
			href: services?.find((service) => service.name.toLowerCase().includes(docker.service))?.href,
			flappy: true
		});
	}

	// Coupure de courant, batterie faible : toujours critique. Batterie à remplacer : selon la source.
	alerts.push(...upsAlerts(ups, severityOf('nut', providers)));

	for (const source of down ?? []) {
		alerts.push({
			id: `source:${source.id}`,
			title: `${source.name} injoignable`,
			meta: 'la source ne répond plus à Preemdesk',
			severity: severityOf(source.id, providers),
			flappy: true
		});
	}

	for (const volume of volumes ?? []) {
		if (volume.pct >= diskPercent) {
			alerts.push({
				id: `disk:${volume.name}`,
				title: `Stockage ${volume.name} à ${Math.round(volume.pct)} %`,
				meta: volume.value,
				severity: volume.pct >= diskCritical ? 'critique' : 'alerte',
				warn: volume.pct < diskCritical
			});
		}
	}

	for (const metric of metrics ?? []) {
		if (metric.warn) {
			alerts.push({
				id: `metric:${metric.label}`,
				title: `Nœud : ${metric.label} élevée`,
				meta: metric.value,
				severity: 'alerte',
				warn: true
			});
		}
	}

	for (const check of checks ?? []) {
		if (!check.ok) {
			alerts.push({
				id: `check:${check.name}`,
				title: `${check.name} en défaut`,
				meta: check.meta,
				severity: severityOf(check.source, providers),
				flappy: true
			});
		}
	}

	return alerts.filter((alert) => alert.severity !== 'info');
}

/**
 * Suit les alertes dans le temps : depuis quand elles durent, lesquelles sont vues. Un « vu »
 * tombe de lui-même si l'alerte change (3 puis 4 conteneurs) ou si elle disparaît puis revient.
 * @param {() => number} [clock]
 */
export function createAlertTracker(clock = Date.now) {
	/** @type {Map<string, { since: number, title: string, seen: boolean }>} */
	const known = new Map();

	return {
		/**
		 * @param {Alert[]} alerts
		 */
		update(alerts) {
			const now = clock();
			const active = new Set(alerts.map((alert) => alert.id));
			for (const id of known.keys()) {
				if (!active.has(id)) known.delete(id);
			}
			const result = [];
			for (const { flappy, ...alert } of alerts) {
				const entry = known.get(alert.id) ?? { since: now, title: alert.title, seen: false };
				if (entry.title !== alert.title) {
					entry.title = alert.title;
					entry.seen = false;
				}
				known.set(alert.id, entry);
				if (flappy && now - entry.since < CONFIRM_MS) continue;
				result.push({ ...alert, seen: entry.seen, ageMs: now - entry.since });
			}
			return result.sort(
				(a, b) => Number(b.severity === 'critique') - Number(a.severity === 'critique')
			);
		},

		/**
		 * @param {string} id
		 * @returns {boolean} Faux si cette alerte n'existe pas.
		 */
		see(id) {
			const entry = known.get(id);
			if (!entry) return false;
			entry.seen = true;
			return true;
		}
	};
}
