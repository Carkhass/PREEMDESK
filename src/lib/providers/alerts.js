import { t } from '#lib/i18n/t.js';
import { upsAlerts } from './nut.js';
import { speedAlerts } from './latency.js';
import { homeAlerts } from './homeassistant.js';
import { routerAlerts } from './freebox.js';
import { backupsAlert } from './backups.js';
import { diskAlerts } from './disks.js';
import { indexersAlert } from './prowlarr.js';
import { uptimeKumaAlert } from './uptimekuma.js';
import { remoteAlerts } from './remote.js';
import { certificateAlerts } from './certificates.js';
import { switchAlerts } from './snmp.js';
import { zabbixAlerts } from './zabbix.js';
import { printerAlerts } from './printer3d.js';
import { kvmAlerts } from './kvm.js';
import { syncAlerts } from './sync.js';
import { automationsAlerts } from './automations.js';
import { gitAlerts } from './git.js';
import { providerInstances } from '#lib/config/instances.js';
import { SOURCES } from '#lib/sources/index.js';

const DEFAULT_DISK_PERCENT = 90;
const DEFAULT_DISK_CRITICAL_PERCENT = 97;
/** Une panne ne compte qu'après ce délai : une réponse perdue ne déclenche pas d'alarme. */
const CONFIRM_MS = 20000;

/** Gravité par défaut de chaque source, tirée de sa fiche. Le tag `severity` de la config la remplace. */
const DEFAULT_SEVERITY = Object.fromEntries(
	SOURCES.filter((source) => source.severity).map((source) => [source.id, source.severity])
);

/**
 * @typedef {import('#lib/sources/common.js').Severity} Severity
 * @typedef {{
 *   id: string,
 *   title: string,
 *   meta: string,
 *   severity: Severity,
 *   href?: string,
 *   service?: string,
 *   short?: string,
 *   flappy?: boolean,
 *   foldedIds?: string[],
 *   warn?: boolean
 * }} Alert
 */

const RANK = { info: 0, warning: 1, critical: 2 };

/** @param {unknown} text */
const compact = (text) =>
	String(text ?? '')
		.toLowerCase()
		.replace(/[^a-z0-9]/g, '');

/**
 * La tuile de Services d'une source : celle qui en lit une mesure (`metric: qbittorrent.torrents`),
 * sinon celle qui porte son nom (« Pi-hole » pour `pihole`), sinon la seule dont le nom contient le
 * sien ou y est contenu (« qBit »). Deux tuiles qui se ressemblent : aucune.
 * @param {any[] | undefined} services
 * @param {string} source
 * @returns {any | null}
 */
export function tileOf(services, source) {
	const list = services ?? [];
	const id = compact(source);
	return (
		list.find((service) => String(service.metric ?? '').startsWith(`${source}.`)) ??
		list.find((service) => compact(service.name) === id) ??
		onlyOne(
			list.filter((service) => {
				const name = compact(service.name);
				return name.length >= 4 && id.length >= 4 && (name.includes(id) || id.includes(name));
			})
		)
	);
}

/**
 * La seule tuile d'une liste, sinon aucune : entre « qBit » et « qBittorrent VPN » pour
 * `qbittorrent`, c'est à `metric` de trancher, pas à l'ordre de la carte.
 * @param {any[]} tiles
 */
const onlyOne = (tiles) => (tiles.length === 1 ? tiles[0] : null);

/**
 * Les sources dont la gravité se règle (onglet GRAVITÉ du mode édition) : chacune de celles déclarées
 * dont la fiche a une gravité, sous son nom, avec la sienne ou celle de son service par défaut.
 * @param {Record<string, any> | undefined} providers `providers` de la config.
 * @returns {{ id: string, severity: Severity }[]}
 */
export function severityChoices(providers) {
	const graded = new Set(SOURCES.filter((source) => source.severity).map((source) => source.id));
	return providerInstances(providers)
		.filter(({ kind }) => graded.has(kind))
		.map(({ name, kind, config }) => ({ id: name, severity: config.severity ?? severityOf(kind) }));
}

/**
 * @param {string} source
 * @param {Record<string, any>} [providers] `providers` de la config.
 * @returns {Severity}
 */
export function severityOf(source, providers = {}) {
	const kind = providers[source]?.kind ?? source;
	return (
		providers[source]?.severity ??
		/** @type {Record<string, Severity>} */ (DEFAULT_SEVERITY)[kind] ??
		'warning'
	);
}

/**
 * Alerte des téléchargements bloqués. Elle vise un service : la carte de ce service la reflète.
 * @param {{ stuck: string[], stalledDays: number, service?: string } | null | undefined} torrents
 *   `service` : le client qui les tient, qBittorrent par défaut.
 */
export function stuckTorrentsAlert(torrents) {
	const stuck = torrents?.stuck ?? [];
	if (!stuck.length || !torrents) return null;
	const names = stuck.slice(0, 2).join(', ');
	return {
		title: t('alert.stuck', { n: stuck.length, days: torrents.stalledDays }),
		meta: `${torrents.service ?? 'qbittorrent'} · stalledDL · ${names}${stuck.length > 2 ? '…' : ''}`,
		service: torrents.service ?? 'qbittorrent',
		short: t('alert.stuck.short', { n: stuck.length })
	};
}

/**
 * Alerte des conteneurs en panne. Elle vise aussi la carte du service Portainer.
 * @param {{ failing: { name: string, reason: string }[], source?: string } | null | undefined} containers
 */
export function containersAlert(containers) {
	const failing = containers?.failing ?? [];
	if (!failing.length) return null;
	return {
		title: t('alert.containers', { n: failing.length }),
		meta: failing
			.slice(0, 2)
			.map(({ name, reason }) => t('{name} : {message}', { name, message: reason }))
			.join(' · '),
		service: containers?.source ?? 'portainer',
		short: t('alert.down.short', { n: failing.length })
	};
}

/**
 * Signale dans les services les alertes qui les concernent. Un service en panne reste en panne.
 * @param {any[]} services
 * @param {{ service?: string, short?: string }[]} alerts
 */
export function applyAlertsToServices(services, alerts) {
	const marks = new Map();
	for (const alert of alerts) {
		const tile = alert.service && tileOf(services, alert.service);
		if (tile && !marks.has(tile)) marks.set(tile, alert);
	}
	return services.map((service) => {
		const alert = marks.get(service);
		if (!alert || service.state === 'off') return service;
		return { ...service, state: 'warn', meta: alert.short ?? service.meta };
	});
}

/**
 * Une panne, une alerte : les tuiles tombées avec la racine d'un incident (`impactChain`) se taisent, et la
 * racine parle pour elles, « gluetun tombé, 3 services touchés », à la plus haute de leurs gravités. Le nombre est
 * celui du tiroir : un conteneur touché sans tuile compte aussi.
 * @param {Alert[]} alerts
 * @param {import('./impact.js').Incident[] | undefined} incidents
 * @returns {Alert[]}
 */
export function foldIncidents(alerts, incidents) {
	let out = alerts;
	for (const { root, touched } of incidents ?? []) {
		const services = touched.filter((link) => link.kind === 'service');
		const ids = new Set(services.map((link) => `service:${link.name}`));
		const folded = out.filter((alert) => ids.has(alert.id));
		if (!folded.length) continue;
		const own =
			root.kind === 'service' ? out.find((a) => a.id === `service:${root.name}`) : undefined;
		const severity = [own, ...folded].reduce(
			(worst, alert) => (alert && RANK[alert.severity] > RANK[worst] ? alert.severity : worst),
			/** @type {Severity} */ ('info')
		);
		/** @type {Alert & { foldedIds?: string[] }} */
		const alert = {
			...own,
			id: own?.id ?? `incident:${root.name}`,
			title: t('alert.incident', { name: root.name, n: touched.length }),
			meta: [root.reason, touched.map((link) => link.name).join(', ')].filter(Boolean).join(' · '),
			severity,
			flappy: true,
			foldedIds: own ? [...ids, own.id] : [...ids]
		};
		out = [...out.filter((a) => !ids.has(a.id) && a !== own), alert];
	}
	return out;
}

/**
 * Évalue les règles d'alerte. Une source tombée crée elle-même une alerte, à sa gravité.
 * Le niveau `info` ne remonte jamais ici : il reste au journal.
 * @param {{
 *   services?: any[],
 *   volumes?: any[],
 *   disks?: { source: string, disks?: any[] | null }[],
 *   metrics?: any[],
 *   checks?: any[],
 *   torrents?: any,
 *   containers?: any,
 *   backups?: any,
 *   indexers?: any,
 *   uptime?: any,
 *   remote?: any,
 *   certificates?: any,
 *   api?: any[],
 *   ups?: any[],
 *   speed?: any,
 *   home?: { data: any, specs: any[] },
 *   router?: any,
 *   printer3d?: any,
 *   kvm?: any,
 *   sync?: any,
 *   automations?: any,
 *   git?: { data: any, severity: Severity }[],
 *   switches?: { source: string, data: any, severity: Severity }[],
 *   zabbix?: { source: string, data: any, severity: Severity }[],
 *   down?: { id: string, name: string }[],
 *   incidents?: import('./impact.js').Incident[],
 *   webhook?: Alert[]
 * }} state
 * @param {{ diskPercent?: number, diskCriticalPercent?: number, providers?: Record<string, any>, switchedOff?: string[] }} [options]
 * @returns {Alert[]}
 */
export function buildAlerts(
	{
		services,
		volumes,
		disks,
		metrics,
		checks,
		torrents,
		containers,
		backups,
		indexers,
		uptime,
		remote,
		certificates,
		api,
		ups,
		speed,
		home,
		router,
		printer3d,
		kvm,
		sync,
		automations,
		git,
		switches,
		zabbix,
		down,
		incidents,
		webhook
	},
	options = {}
) {
	const diskPercent = options.diskPercent ?? DEFAULT_DISK_PERCENT;
	const diskCritical = options.diskCriticalPercent ?? DEFAULT_DISK_CRITICAL_PERCENT;
	const { providers } = options;
	const off = new Set(options.switchedOff ?? []);
	/** @type {Alert[]} */
	const alerts = [];

	for (const service of services ?? []) {
		if (service.state === 'off') {
			if (off.has(`service:${service.name}`) || off.has(service.name)) continue;
			alerts.push({
				id: `service:${service.name}`,
				title: t('alert.service.down', { name: service.name }),
				meta: service.meta,
				href: service.href,
				severity: service.severity ?? 'warning',
				flappy: true
			});
		} else if (service.state === 'warn') {
			// Répondre mal n'est pas être tombé : une alerte, jamais critique.
			alerts.push({
				id: `service:${service.name}`,
				title: t('alert.service.slow', { name: service.name }),
				meta: service.meta,
				href: service.href,
				severity: service.severity === 'info' ? 'info' : 'warning',
				flappy: true,
				warn: true
			});
		}
	}

	// Une sauvegarde en retard n'est pas une panne : alerte simple, sauf gravité choisie pour Proxmox Backup Server.
	const saved = backupsAlert(backups);
	if (saved) {
		alerts.push({
			...saved,
			id: 'backups',
			warn: true,
			severity: backups?.kind === 'pbs' ? severityOf(saved.service, providers) : 'warning',
			href: tileOf(services, saved.service)?.href
		});
	}

	const finders = indexersAlert(indexers);
	if (finders) {
		alerts.push({
			...finders,
			id: 'indexers',
			warn: true,
			severity: severityOf(finders.service, providers),
			href: tileOf(services, finders.service)?.href,
			flappy: true
		});
	}

	const kuma = uptimeKumaAlert(uptime);
	if (kuma) {
		alerts.push({
			...kuma,
			id: 'uptimekuma',
			severity: severityOf(kuma.service, providers),
			href: tileOf(services, kuma.service)?.href,
			flappy: true
		});
	}
	alerts.push(
		...remoteAlerts(remote),
		...certificateAlerts(certificates),
		...switchAlerts(switches ?? []),
		...zabbixAlerts(zabbix ?? [])
	);
	// Les conditions des cartes API : déjà jugées, avec la gravité de leur source.
	for (const alert of api ?? []) {
		alerts.push({
			...alert,
			warn: alert.severity !== 'critical',
			href: tileOf(services, alert.service)?.href,
			flappy: true
		});
	}

	const stuck = stuckTorrentsAlert(torrents);
	const docker = containersAlert(containers);
	if (stuck) {
		alerts.push({
			...stuck,
			id: 'torrents',
			warn: true,
			severity: severityOf(stuck.service, providers),
			href: tileOf(services, stuck.service)?.href
		});
	}
	if (docker) {
		alerts.push({
			...docker,
			id: 'containers',
			severity: severityOf(docker.service, providers),
			href: tileOf(services, docker.service)?.href,
			flappy: true
		});
	}

	// Coupure de courant, batterie faible : toujours critique. Batterie à remplacer : selon la source.
	alerts.push(...upsAlerts(ups, severityOf(providers?.nut ? 'nut' : 'apcupsd', providers)));
	alerts.push(...speedAlerts(speed));
	if (home) alerts.push(...homeAlerts(home.data, home.specs));
	alerts.push(...routerAlerts(router, router?.name ?? 'Box'));
	alerts.push(...printerAlerts(printer3d?.printers));
	alerts.push(...kvmAlerts(kvm?.kvms));
	alerts.push(...syncAlerts(sync));
	alerts.push(...automationsAlerts(automations));
	for (const entry of git ?? []) alerts.push(...gitAlerts(entry.data, entry.severity));

	/**
	 * Une panne, une alerte : la tuile tombée d'une source garde seule sa ligne, à la plus haute gravité.
	 * @param {string} source
	 * @param {Severity} severity
	 * @param {string} note
	 */
	const joinTile = (source, severity, note) => {
		const tile = tileOf(services, source);
		const alert = tile?.state === 'off' && alerts.find((a) => a.id === `service:${tile.name}`);
		if (!alert) return false;
		if (RANK[severity] > RANK[alert.severity]) alert.severity = severity;
		if (!alert.meta?.includes(note)) alert.meta = alert.meta ? `${alert.meta} · ${note}` : note;
		return true;
	};

	for (const source of down ?? []) {
		const severity = severityOf(source.id, providers);
		if (joinTile(source.id, severity, t('alert.source.apiToo'))) continue;
		alerts.push({
			id: `source:${source.id}`,
			title: t('alert.source.down', { name: source.name }),
			meta: t('alert.source.down.meta'),
			severity,
			flappy: true
		});
	}

	for (const volume of volumes ?? []) {
		// Une grappe RAID ou un pool en défaut, un volume passé en lecture seule : le disque meurt peut-être.
		if (volume.problem) {
			alerts.push({
				id: `disk-health:${volume.name}`,
				title: t('alert.volume.problem', { name: volume.name, problem: volume.problem }),
				meta: String(volume.value).replace(`${volume.problem} · `, ''),
				severity: 'critical'
			});
		}
		// Un disque de données d'un array Unraid se remplit exprès, l'un après l'autre (fill-up,
		// high-water) : l'array entier dit s'il reste de la place, le disque seul n'alerte qu'au seuil
		// critique, où une écriture liée à lui risque d'échouer.
		if (volume.member && volume.pct < diskCritical) continue;
		if (volume.pct >= diskPercent) {
			alerts.push({
				id: `disk:${volume.name}`,
				title: t('alert.volume.full', { name: volume.name, pct: Math.round(volume.pct) }),
				meta: volume.value,
				severity: volume.pct >= diskCritical ? 'critical' : 'warning',
				warn: volume.pct < diskCritical
			});
		}
	}

	alerts.push(...diskAlerts(disks ?? []));

	for (const metric of metrics ?? []) {
		if (metric.warn) {
			alerts.push({
				id: `metric:${metric.label}`,
				title: t('alert.node.metric', { label: metric.label }),
				meta: metric.value,
				severity: 'warning',
				warn: true
			});
		}
	}

	for (const check of checks ?? []) {
		// Une valeur qu'on ne peut plus lire n'est pas une panne : la source muette a déjà la sienne.
		if (check.mute && (check.ok || check.unknown)) {
			const severity = severityOf(check.source, providers);
			if (joinTile(check.source, 'warning', t('alert.source.apiToo'))) continue;
			alerts.push({
				id: `api:${check.source}`,
				title: t('alert.source.down', { name: check.mute }),
				meta: check.ok
					? t('alert.source.flaky')
					: t('{name} : {message}', { name: check.name, message: check.meta }),
				severity: severity === 'info' ? 'info' : 'warning',
				warn: true
			});
		} else if (!check.ok && !check.unknown) {
			const baseSeverity = severityOf(check.source, providers);
			const isOutage = check.meta === t('injoignable');
			// Une alerte secondaire d'un bloqueur DNS (filtrage en pause, pas une panne) reste `warning`
			// sauf gravité explicitement écrite dans le YAML ; seule la source injoignable est critique.
			const isDnsBlocker =
				check.source === 'adguard' || check.source === 'pihole' || check.source === 'technitium';
			const severity =
				isDnsBlocker && !isOutage && !providers?.[check.source]?.severity
					? 'warning'
					: baseSeverity;
			const note = isOutage
				? t('alert.source.apiToo')
				: t('{name} : {message}', { name: check.name, message: check.meta });
			if (joinTile(check.source, severity, note)) continue;
			alerts.push({
				id: `check:${check.name}`,
				title: t('alert.check.failed', { name: check.name }),
				meta: check.meta,
				severity,
				flappy: true
			});
		}
	}

	if (webhook?.length) alerts.push(...webhook);

	return foldIncidents(alerts, incidents).filter((alert) => {
		if (alert.severity === 'info') return false;
		if (off.has(alert.id)) return false;
		if (alert.id.startsWith('incident:')) {
			const name = alert.id.slice('incident:'.length);
			if (off.has(`guest:${name}`) || off.has(`container:${name}`) || off.has(name)) return false;
		}
		return true;
	});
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
			const previous = new Map(known);
			for (const id of known.keys()) {
				if (!active.has(id)) known.delete(id);
			}
			const result = [];
			for (const { flappy, foldedIds, ...alert } of alerts) {
				let entry = known.get(alert.id);
				if (!entry) {
					// Si une panne de service déjà vue se replie sous un incident parent, conserver son « vu ».
					const inherited = foldedIds?.map((id) => previous.get(id)).find(Boolean);
					entry = {
						since: inherited?.since ?? now,
						title: alert.title,
						seen: inherited?.seen ?? false
					};
				} else if (entry.title !== alert.title) {
					entry.title = alert.title;
					entry.seen = false;
				}
				known.set(alert.id, entry);
				if (flappy && now - entry.since < CONFIRM_MS) continue;
				result.push({ ...alert, seen: entry.seen, ageMs: now - entry.since });
			}
			return result.sort(
				(a, b) => Number(b.severity === 'critical') - Number(a.severity === 'critical')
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
