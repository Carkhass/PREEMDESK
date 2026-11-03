const DEFAULT_DISK_PERCENT = 90;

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
 * Évalue les règles d'alerte. Une source absente ne déclenche rien : son widget dit déjà
 * qu'elle est hors ligne.
 * @param {{ services?: any[], volumes?: any[], metrics?: any[], checks?: any[], torrents?: any, containers?: any }} state
 * @param {{ diskPercent?: number }} [options]
 */
export function buildAlerts(
	{ services, volumes, metrics, checks, torrents, containers },
	options = {}
) {
	const diskPercent = options.diskPercent ?? DEFAULT_DISK_PERCENT;
	/** @type {{ title: string, meta: string, href?: string, service?: string, short?: string }[]} */
	const alerts = [];

	for (const service of services ?? []) {
		if (service.state === 'off') {
			alerts.push({
				title: `${service.name} ne répond plus`,
				meta: service.meta,
				href: service.href
			});
		} else if (service.state === 'warn') {
			alerts.push({ title: `${service.name} répond mal`, meta: service.meta, href: service.href });
		}
	}

	for (const linked of [stuckTorrentsAlert(torrents), containersAlert(containers)]) {
		if (!linked) continue;
		const target = services?.find((service) => service.name.toLowerCase().includes(linked.service));
		alerts.push({ ...linked, href: target?.href });
	}

	for (const volume of volumes ?? []) {
		if (volume.pct >= diskPercent) {
			alerts.push({
				title: `Stockage ${volume.name} à ${Math.round(volume.pct)} %`,
				meta: volume.value
			});
		}
	}

	for (const metric of metrics ?? []) {
		if (metric.warn) {
			alerts.push({ title: `Nœud : ${metric.label} élevée`, meta: metric.value });
		}
	}

	for (const check of checks ?? []) {
		if (!check.ok) alerts.push({ title: `${check.name} en défaut`, meta: check.meta });
	}

	return alerts;
}
