import { t } from '#lib/i18n/t.js';
import { eventLabel } from './frigate.js';

const SUMMARY_EVERY_MS = 5 * 60 * 1000;
const FIRST_DETECTIONS = 20;

/**
 * @typedef {{
 *   services?: { name: string, state: string, meta: string }[],
 *   detections?: any[],
 *   torrents?: { total: number, downloading: number, stuck: string[], service?: string } | null,
 *   containers?: { total: number, running: number, failing: { name: string, reason: string }[], source?: string } | null,
 *   network?: { checks: { name: string, meta: string, ok: boolean, unknown?: boolean }[], stats: { label: string, value: string }[] } | null,
 *   streams?: { id: string, title: string, user: string }[],
 *   node?: { name: string, cpu: number, ram: number, pressure: string } | null,
 *   summaryAt?: number
 * }} Snapshot
 */

/**
 * Lignes du journal entre deux relevés : ce qui a changé, plus un bilan toutes les cinq minutes.
 * Une source absente du relevé n'écrit rien.
 * @param {Snapshot | null} before
 * @param {Snapshot} now
 * @param {number} [at] Millisecondes.
 * @returns {{ lines: { kind: string, text: string, time?: number }[], snapshot: Snapshot }}
 */
export function diffEvents(before, now, at = Date.now()) {
	/** @type {{ kind: string, text: string, time?: number }[]} */
	const lines = [];
	const due = !before || at - (before.summaryAt ?? 0) >= SUMMARY_EVERY_MS;
	// Portainer ou Docker : le journal dit lequel a vu les conteneurs, et les filtre à ce nom.
	const containerTag = now.containers?.source ?? before?.containers?.source ?? 'portainer';
	const torrentTag = now.torrents?.service ?? before?.torrents?.service ?? 'qbittorrent';

	for (const service of now.services ?? []) {
		const previous = before?.services?.find((other) => other.name === service.name);
		if (!previous) {
			lines.push(
				service.state === 'off'
					? { kind: 'alert', text: t('log.ping.downAtStart', { name: service.name }) }
					: { kind: 'muted', text: `[ping] ${service.name} · ${service.meta}` }
			);
			continue;
		}
		// Déclarée éteinte : ni panne, ni retour.
		if (previous.state === service.state || service.state === 'stopped') continue;
		if (service.state === 'off')
			lines.push({ kind: 'alert', text: t('log.ping.down', { name: service.name }) });
		else if (service.state === 'warn')
			lines.push({
				kind: 'alert',
				text: t('log.ping.slow', { name: service.name, meta: service.meta })
			});
		else lines.push({ kind: 'ok', text: t('log.ping.up', { name: service.name }) });
	}

	const newest = before?.detections?.[0]?.start_time ?? 0;
	const detections = (now.detections ?? [])
		.filter((event) => event.start_time > newest)
		.slice(0, before ? undefined : FIRST_DETECTIONS)
		.reverse();
	for (const event of detections) {
		lines.push({
			kind: 'info',
			text: `[frigate] ${eventLabel(event)} · ${event.camera}`,
			time: event.start_time
		});
	}

	if (now.streams) {
		for (const stream of now.streams) {
			if (!before?.streams?.some((other) => other.id === stream.id)) {
				lines.push({
					kind: 'info',
					text: t('log.plex.watch', { user: stream.user, title: stream.title })
				});
			}
		}
		for (const stream of before?.streams ?? []) {
			if (!now.streams.some((other) => other.id === stream.id)) {
				lines.push({ kind: 'muted', text: t('log.plex.end', { title: stream.title }) });
			}
		}
	}

	if (now.torrents && now.torrents.stuck.length !== (before?.torrents?.stuck.length ?? 0)) {
		const count = now.torrents.stuck.length;
		lines.push(
			count
				? { kind: 'alert', text: t('log.torrents.stuck', { n: count, tag: torrentTag }) }
				: { kind: 'ok', text: t('log.torrents.clear', { tag: torrentTag }) }
		);
	}

	for (const container of now.containers?.failing ?? []) {
		if (!before?.containers?.failing.some((other) => other.name === container.name)) {
			lines.push({
				kind: 'alert',
				text: `[${containerTag}] ${container.name} : ${container.reason}`
			});
		}
	}
	for (const container of before?.containers?.failing ?? []) {
		if (now.containers && !now.containers.failing.some((other) => other.name === container.name)) {
			lines.push({
				kind: 'ok',
				text: t('log.container.ok', { tag: containerTag, name: container.name })
			});
		}
	}

	for (const check of now.network?.checks ?? []) {
		// Une source muette n'est ni une panne ni un retour : l'état d'avant ne compte plus.
		if (check.unknown) continue;
		const previous = before?.network?.checks.find(
			(other) => other.name === check.name && !other.unknown
		);
		if (previous?.ok === check.ok) continue;
		if (!check.ok)
			lines.push({
				kind: 'alert',
				text: t('log.network.failed', { name: check.name, meta: check.meta })
			});
		else if (previous) lines.push({ kind: 'ok', text: t('log.network.ok', { name: check.name }) });
	}

	if (due) {
		const services = now.services ?? [];
		if (services.length) {
			const up = services.filter((service) => service.state === 'up').length;
			lines.push({
				kind: 'ok',
				text: t('log.ping.summary', { n: up, total: services.length })
			});
		}
		if (now.node) {
			lines.push({
				kind: 'muted',
				text: `[${now.node.name.toLowerCase()}] cpu ${now.node.cpu} % · ram ${now.node.ram} % · ${now.node.pressure}`
			});
		}
		const stats = now.network?.stats ?? [];
		if (stats.length) {
			lines.push({
				kind: 'info',
				text: `[dns] ${stats.map((stat) => `${stat.label} ${stat.value}`).join(' · ')}`
			});
		}
		if (now.containers) {
			lines.push({
				kind: 'muted',
				text: t('log.containers.summary', {
					tag: containerTag,
					n: now.containers.running,
					total: now.containers.total
				})
			});
		}
		if (now.torrents) {
			lines.push({
				kind: 'muted',
				text: t('log.torrents.summary', {
					tag: torrentTag,
					n: now.torrents.total,
					downloading: now.torrents.downloading
				})
			});
		}
	}

	return {
		lines,
		snapshot: { ...now, summaryAt: due ? at : before?.summaryAt }
	};
}

/**
 * Textes du bandeau, à partir du dernier relevé.
 * @param {Snapshot | null} snapshot
 */
export function tickerItems(snapshot) {
	if (!snapshot) return [];
	/** @type {string[]} */
	const items = [];
	const services = snapshot.services ?? [];
	if (services.length) {
		const up = services.filter((service) => service.state === 'up').length;
		items.push(t('services · {up} en ligne sur {total}', { up, total: services.length }));
		for (const service of services) {
			if (service.state === 'off' || service.state === 'warn') {
				items.push(`${service.name.toLowerCase()} · ${service.meta}`);
			}
		}
	}
	if (snapshot.node) {
		items.push(
			`${snapshot.node.name.toLowerCase()} · cpu ${snapshot.node.cpu} % · ram ${snapshot.node.ram} %`
		);
	}
	for (const check of snapshot.network?.checks ?? []) {
		items.push(`${check.name.toLowerCase()} · ${check.meta}`);
	}
	for (const stat of snapshot.network?.stats ?? []) {
		items.push(`${stat.label} · ${stat.value}`);
	}
	if (snapshot.containers) {
		items.push(
			t(
				{
					one: 'conteneurs · {n} actif sur {total}',
					other: 'conteneurs · {n} actifs sur {total}'
				},
				{ n: snapshot.containers.running, total: snapshot.containers.total }
			)
		);
	}
	if (snapshot.torrents) {
		items.push(
			t(
				{
					one: '{tag} · {n} téléchargement · {downloading} en cours',
					other: '{tag} · {n} téléchargements · {downloading} en cours'
				},
				{
					tag: snapshot.torrents.service ?? 'qbittorrent',
					n: snapshot.torrents.total,
					downloading: snapshot.torrents.downloading
				}
			)
		);
	}
	items.push(
		snapshot.streams?.length
			? t(
					{ one: 'lecture · {n} flux', other: 'lecture · {n} flux' },
					{ n: snapshot.streams.length }
				)
			: t('lecture · aucun flux')
	);
	return items;
}
