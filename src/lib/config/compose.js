import { t } from '#lib/i18n/t.js';
import { parse } from 'yaml';
import { SOURCES, sourceById } from '#lib/sources/index.js';
import { LOGOS } from '#lib/widgets/services/logos.js';

/**
 * Connaissances homelab pour relier un service Compose (image, nom, ports, labels)
 * à une tuile Services et/ou une API Preemdesk.
 * @type {{
 *   kind?: string,
 *   name: string,
 *   group: string,
 *   port?: number,
 *   tls?: boolean,
 *   icon?: string,
 *   pattern: RegExp
 * }[]}
 */
export const COMPOSE_CATALOG = [
	{ kind: 'sonarr', name: 'Sonarr', group: 'Médias', port: 8989, pattern: /(^|\/)sonarr\b/i },
	{ kind: 'radarr', name: 'Radarr', group: 'Médias', port: 7878, pattern: /(^|\/)radarr\b/i },
	{ kind: 'lidarr', name: 'Lidarr', group: 'Médias', port: 8686, pattern: /(^|\/)lidarr\b/i },
	{ kind: 'prowlarr', name: 'Prowlarr', group: 'Médias', port: 9696, pattern: /(^|\/)prowlarr\b/i },
	{
		kind: 'overseerr',
		name: 'Seerr',
		group: 'Médias',
		port: 5055,
		icon: 'overseerr',
		pattern: /(^|\/)(overseerr|jellyseerr|seerr)\b/i
	},
	{ kind: 'tautulli', name: 'Tautulli', group: 'Médias', port: 8181, pattern: /(^|\/)tautulli\b/i },
	{ kind: 'plex', name: 'Plex', group: 'Médias', port: 32400, pattern: /(^|\/)plex(mediaserver)?\b/i },
	{ kind: 'jellyfin', name: 'Jellyfin', group: 'Médias', port: 8096, pattern: /(^|\/)jellyfin\b/i },
	{ kind: 'emby', name: 'Emby', group: 'Médias', port: 8096, pattern: /(^|\/)emby\b/i },
	{ kind: 'silo', name: 'Silo', group: 'Médias', port: 8080, pattern: /(^|\/)silo(-server)?(?=[:@]|$)/i },
	{ kind: 'navidrome', name: 'Navidrome', group: 'Médias', port: 4533, pattern: /(^|\/)navidrome\b/i },
	{
		kind: 'audiobookshelf',
		name: 'Audiobookshelf',
		group: 'Médias',
		port: 13378,
		pattern: /(^|\/)audiobookshelf\b/i
	},
	{ kind: 'immich', name: 'Immich', group: 'Médias', port: 2283, pattern: /immich[-_]server\b|^immich$/i },
	{ kind: 'nextcloud', name: 'Nextcloud', group: 'Médias', port: 80, pattern: /(^|\/)nextcloud\b/i },
	{
		kind: 'paperless',
		name: 'Paperless-ngx',
		group: 'Outils',
		port: 8000,
		pattern: /(^|\/)paperless(-ngx)?\b/i
	},
	{ kind: 'qbittorrent', name: 'qBittorrent', group: 'Médias', port: 8080, pattern: /(^|\/)qbittorrent\b/i },
	{
		kind: 'transmission',
		name: 'Transmission',
		group: 'Médias',
		port: 9091,
		pattern: /(^|\/)transmission\b/i
	},
	{ kind: 'deluge', name: 'Deluge', group: 'Médias', port: 8112, pattern: /(^|\/)deluge\b/i },
	{ kind: 'sabnzbd', name: 'SABnzbd', group: 'Médias', port: 8080, pattern: /(^|\/)sabnzbd\b/i },
	{ kind: 'nzbget', name: 'NZBGet', group: 'Médias', port: 6789, pattern: /(^|\/)nzbget\b/i },
	{
		kind: 'homeassistant',
		name: 'Home Assistant',
		group: 'Maison',
		port: 8123,
		pattern: /home[-_]?assistant\b/i
	},
	{ kind: 'frigate', name: 'Frigate', group: 'Maison', port: 5000, pattern: /(^|\/)frigate\b/i },
	{ kind: 'adguard', name: 'AdGuard Home', group: 'Réseau', port: 3000, pattern: /adguard/i },
	{ kind: 'pihole', name: 'Pi-hole', group: 'Réseau', port: 80, pattern: /pi[-_]?hole/i },
	{ kind: 'technitium', name: 'Technitium DNS', group: 'Réseau', port: 5380, pattern: /technitium/i },
	{ kind: 'caddy', name: 'Caddy', group: 'Réseau', port: 2019, pattern: /(^|\/)caddy\b/i },
	{ kind: 'traefik', name: 'Traefik', group: 'Réseau', port: 8080, pattern: /(^|\/)traefik\b/i },
	{
		kind: 'npm',
		name: 'Nginx Proxy Manager',
		group: 'Réseau',
		port: 81,
		pattern: /nginx[-_]?proxy[-_]?manager/i
	},
	{ kind: 'crowdsec', name: 'CrowdSec', group: 'Réseau', port: 8080, pattern: /(^|\/)crowdsec\b/i },
	{
		kind: 'speedtest-tracker',
		name: 'Speedtest Tracker',
		group: 'Réseau',
		port: 80,
		pattern: /speedtest[-_]tracker/i
	},
	{ kind: 'myspeed', name: 'MySpeed', group: 'Réseau', port: 5216, pattern: /(^|\/)myspeed\b/i },
	{
		kind: 'portainer',
		name: 'Portainer',
		group: 'Infrastructure',
		port: 9443,
		tls: true,
		pattern: /(^|\/)portainer(-ce|-ee)?\b/i
	},
	{
		kind: 'wud',
		name: "What's Up Docker",
		group: 'Infrastructure',
		port: 3000,
		pattern: /whats[-_]?up[-_]?docker|\bwud\b/i
	},
	{ kind: 'cup', name: 'Cup', group: 'Infrastructure', port: 8000, pattern: /(^|\/)cup\b/i },
	{ kind: 'uptimekuma', name: 'Uptime Kuma', group: 'Infrastructure', port: 3001, pattern: /uptime[-_]?kuma/i },
	{ kind: 'gatus', name: 'Gatus', group: 'Infrastructure', port: 8080, pattern: /(^|\/)gatus\b/i },
	{ kind: 'beszel', name: 'Beszel', group: 'Infrastructure', port: 8090, pattern: /(^|\/)beszel\b/i },
	{ kind: 'scrutiny', name: 'Scrutiny', group: 'Infrastructure', port: 8080, pattern: /(^|\/)scrutiny\b/i },
	{ kind: 'node-exporter', name: 'Node Exporter', group: 'Infrastructure', port: 9100, pattern: /node[-_]exporter/i },
	{ kind: 'glances', name: 'Glances', group: 'Infrastructure', port: 61208, pattern: /(^|\/)glances\b/i },
	{ kind: 'miniflux', name: 'Miniflux', group: 'Outils', port: 8080, pattern: /(^|\/)miniflux\b/i },
	{ kind: 'freshrss', name: 'FreshRSS', group: 'Outils', port: 80, pattern: /(^|\/)freshrss\b/i },
	{ name: 'Grafana', group: 'Infrastructure', port: 3000, icon: 'grafana', pattern: /(^|\/)grafana\b/i },
	{ name: 'Vaultwarden', group: 'Outils', port: 80, icon: 'vaultwarden', pattern: /(^|\/)vaultwarden\b/i },
	{ name: 'Prometheus', group: 'Infrastructure', port: 9090, icon: 'prometheus', pattern: /(^|\/)prometheus\b/i },
	{ name: 'Homepage', group: 'Outils', port: 3000, icon: 'homepage', pattern: /(^|\/)homepage\b/i }
];

const IGNORE_NO_PORT =
	/^(postgres(ql)?|mariadb|mysql|redis|valkey|memcached|mongo(db)?|gluetun|watchtower|socket[-_]?proxy|cloudflared|flaresolverr|immich[-_]?machine[-_]?learning)$/i;
const TLS_PORTS = new Set([443, 8443, 9443, 8006, 8007, 5001]);

/** @param {unknown} value */
const text = (value) => (typeof value === 'string' ? value.trim() : typeof value === 'number' ? String(value) : '');
/** @param {unknown} value */
const isHttp = (value) => /^https?:\/\/\S+$/i.test(text(value));
/** @param {unknown} value */
const isTrue = (value) => ['true', '1', 'yes', 'oui'].includes(text(value).toLowerCase());
/** @param {unknown} value */
const isFalse = (value) => ['false', '0', 'no', 'non'].includes(text(value).toLowerCase());

/**
 * Lit `labels:` d'un service Compose (carte ou liste `cle=valeur`).
 * @param {any} raw
 * @returns {Record<string, string>}
 */
export function parseComposeLabels(raw) {
	/** @type {Record<string, string>} */
	const out = {};
	if (Array.isArray(raw)) {
		for (const item of raw) {
			const entry = text(item);
			const eq = entry.indexOf('=');
			if (eq > 0) out[entry.slice(0, eq).trim()] = entry.slice(eq + 1).trim();
		}
		return out;
	}
	if (raw && typeof raw === 'object') {
		for (const [k, v] of Object.entries(raw)) out[k.trim()] = text(v);
	}
	return out;
}

/**
 * Extrait les ports publiés d'un service Compose (`"8989:8989"`, `"127.0.0.1:8080:80/tcp"`, `{ published, target }`).
 * @param {any} rawPorts
 * @returns {{ hostPort: number, containerPort: number, hostIp: string }[]}
 */
export function parseComposePorts(rawPorts) {
	if (!Array.isArray(rawPorts)) return [];
	/** @type {{ hostPort: number, containerPort: number, hostIp: string }[]} */
	const parsed = [];
	for (const entry of rawPorts) {
		if (entry && typeof entry === 'object') {
			const hostPort = Number.parseInt(String(entry.published ?? entry.target ?? ''), 10);
			const containerPort = Number.parseInt(String(entry.target ?? entry.published ?? ''), 10);
			if (Number.isInteger(hostPort) && hostPort > 0 && hostPort <= 65535) {
				parsed.push({
					hostPort,
					containerPort: Number.isInteger(containerPort) ? containerPort : hostPort,
					hostIp: text(entry.host_ip)
				});
			}
			continue;
		}
		const clean = text(entry).replace(/\/(tcp|udp)$/i, '');
		if (!clean || clean.includes('$')) continue;
		const parts = clean.split(':');
		let hostIp = '';
		let hostSide = '';
		let containerSide = '';
		if (parts.length === 1) {
			hostSide = parts[0];
			containerSide = parts[0];
		} else if (parts.length === 2) {
			hostSide = parts[0];
			containerSide = parts[1];
		} else if (parts.length >= 3) {
			hostIp = parts.slice(0, -2).join(':');
			hostSide = parts[parts.length - 2];
			containerSide = parts[parts.length - 1];
		}
		const hostPort = Number.parseInt(hostSide.split('-')[0], 10);
		const containerPort = Number.parseInt(containerSide.split('-')[0], 10);
		if (Number.isInteger(hostPort) && hostPort > 0 && hostPort <= 65535) {
			parsed.push({
				hostPort,
				containerPort: Number.isInteger(containerPort) ? containerPort : hostPort,
				hostIp
			});
		}
	}
	return parsed;
}

/**
 * Cherche un hôte Traefik (`traefik.http.routers.*.rule=Host(...)`) dans les étiquettes.
 * @param {Record<string, string>} labels
 */
function traefikHref(labels) {
	for (const [k, v] of Object.entries(labels)) {
		if (!/^traefik\.http\.routers\..+\.rule$/i.test(k)) continue;
		const match = /Host\([`'"]([a-z0-9.-]+)[`'"]\)/i.exec(v);
		if (match) return `https://${match[1]}`;
	}
	return '';
}

/**
 * Normalise un hôte ou IP saisi pour construire les adresses (`192.168.1.10`, `nas.local`…).
 * @param {unknown} raw
 */
export function cleanHostBase(raw) {
	const value = text(raw)
		.replace(/^https?:\/\//i, '')
		.replace(/\/.*$/, '')
		.replace(/:\d+$/, '');
	return /^[a-z0-9.-]{1,120}$/i.test(value) ? value : '192.168.1.10';
}

/** @param {string} name */
function prettyName(name) {
	return name
		.split(/[-_]+/)
		.filter(Boolean)
		.map((part) => (part.length <= 3 ? part.toUpperCase() : part[0].toUpperCase() + part.slice(1)))
		.join(' ');
}

/** @param {string} value */
function labelSeverity(value) {
	const raw = value.toLowerCase();
	if (raw === 'critical' || raw === 'critique') return 'critical';
	if (raw === 'warning' || raw === 'warn' || raw === 'alerte') return 'warning';
	if (raw === 'info') return 'info';
	return undefined;
}

/**
 * @typedef {{
 *   services: { group: string, items: ({ name: string, href: string } & Record<string, any>)[] }[],
 *   sources: { id: string, kind: string, values: Record<string, any>, from: string, url: string | null }[],
 *   apiHints: { kind: string, name: string, url: string, href: string, container: string, configured: boolean }[],
 *   notes: string[]
 * }} ComposePlan
 */

/**
 * Analyse un `docker-compose.yml` pour proposer les tuiles Services et les API détectées,
 * sans écrire de secrets dans le YAML et sans doubler l'existant.
 * @param {string} composeYaml
 * @param {{ services: string[], providers: Record<string, any> }} current
 * @param {{ hostBase?: string }} [options]
 * @returns {ComposePlan}
 */
export function composeImport(composeYaml, current, options = {}) {
	const hostBase = cleanHostBase(options.hostBase || '192.168.1.10');
	const parsed = parse(composeYaml);
	if (!parsed || typeof parsed !== 'object' || !parsed.services || typeof parsed.services !== 'object') {
		return {
			services: [],
			sources: [],
			apiHints: [],
			notes: [t('Aucune section services: trouvée dans ce docker-compose.yml.')]
		};
	}

	const entries = Object.entries(parsed.services);
	/** @type {Map<string, { hostPort: number, containerPort: number, hostIp: string }[]>} */
	const rawPortsByKey = new Map();
	/** @type {Set<string>} */
	const networkLenders = new Set();
	for (const [serviceKey, def] of entries) {
		if (!def || typeof def !== 'object') continue;
		rawPortsByKey.set(serviceKey, parseComposePorts(def.ports));
		const lender = /^service:(.+)$/i.exec(text(def.network_mode))?.[1]?.trim();
		if (lender) networkLenders.add(lender);
	}

	const takenServices = new Set(current.services.map((name) => name.toLowerCase()));
	const providers = { ...current.providers };
	/** @type {Map<string, ({ name: string, href: string } & Record<string, any>)[]>} */
	const groups = new Map();
	/** @type {ComposePlan['sources']} */
	const sources = [];
	/** @type {ComposePlan['apiHints']} */
	const apiHints = [];
	/** @type {string[]} */
	const notes = [];

	for (const [serviceKey, def] of entries) {
		if (!def || typeof def !== 'object') continue;
		const labels = parseComposeLabels(def.labels);
		if (isTrue(labels['preemdesk.ignore'])) {
			notes.push(t('{serviceKey} : ignoré par preemdesk.ignore', { serviceKey }));
			continue;
		}
		const containerName = text(def.container_name) || serviceKey;
		const image = text(def.image);
		const targetText = `${image} ${serviceKey} ${containerName}`;
		const hint = COMPOSE_CATALOG.find(
			(item) => item.pattern.test(image) || item.pattern.test(serviceKey) || item.pattern.test(containerName)
		);
		const labelKind = text(labels['preemdesk.api'] ?? labels['preemdesk.source']).toLowerCase();
		const matchedKind = labelKind && sourceById(labelKind) ? labelKind : hint?.kind;

		let ports = rawPortsByKey.get(serviceKey) ?? [];
		const netMode = text(def.network_mode);
		const parentMatch = /^service:(.+)$/i.exec(netMode);
		if (!ports.length && parentMatch) {
			ports = rawPortsByKey.get(parentMatch[1].trim()) ?? [];
		}

		const preferredPort =
			ports.find((p) => hint?.port && (p.containerPort === hint.port || p.hostPort === hint.port)) ??
			ports[0];

		const explicitHref = isHttp(labels['preemdesk.href'])
			? text(labels['preemdesk.href'])
			: traefikHref(labels);

		const internalIp =
			preferredPort?.hostIp && preferredPort.hostIp !== '0.0.0.0' && preferredPort.hostIp !== '127.0.0.1'
				? preferredPort.hostIp
				: hostBase;
		const internalUrl = preferredPort
			? `${hint?.tls || TLS_PORTS.has(preferredPort.hostPort) ? 'https' : 'http'}://${internalIp}:${preferredPort.hostPort}`
			: '';

		const shortImage = image.split('/').pop()?.split(':')[0] ?? '';
		const isInfraDaemon =
			(IGNORE_NO_PORT.test(serviceKey) || IGNORE_NO_PORT.test(shortImage) || networkLenders.has(serviceKey)) &&
			!labels['preemdesk.name'] &&
			!labels['preemdesk.href'];

		const href = explicitHref || internalUrl;
		if (!href || isInfraDaemon) {
			if (!href && !IGNORE_NO_PORT.test(serviceKey) && !IGNORE_NO_PORT.test(shortImage)) {
				notes.push(t('{serviceKey} : aucun port publié ni adresse web, non ajouté à Services', { serviceKey }));
			}
		} else {
			const tileName = (text(labels['preemdesk.name']) || hint?.name || prettyName(serviceKey)).slice(0, 40);
			if (takenServices.has(tileName.toLowerCase())) {
				notes.push(t('{tileName} : déjà dans Services, gardé tel quel', { tileName }));
			} else {
				const group = (text(labels['preemdesk.group']) || (hint?.group && t(hint.group)) || 'Docker').slice(0, 40);
				const pingLabel = labels['preemdesk.ping'];
				const mono = text(labels['preemdesk.mono']).slice(0, 3).toUpperCase();
				const metric = text(labels['preemdesk.metric']);
				const iconRaw = text(labels['preemdesk.icon'] || hint?.icon || '').toLowerCase();
				const meta = text(labels['preemdesk.meta']).slice(0, 80);
				const severity = labelSeverity(text(labels['preemdesk.severity']));
				const frame = isFalse(labels['preemdesk.frame'])
					? false
					: isTrue(labels['preemdesk.frame'])
						? true
						: undefined;

				/** @type {{ name: string, href: string } & Record<string, any>} */
				const tile = {
					name: tileName,
					href,
					container: containerName,
					...(isHttp(pingLabel)
						? { ping: text(pingLabel) }
						: isFalse(pingLabel)
							? { ping: false }
							: {}),
					...(mono ? { mono } : {}),
					...(iconRaw && iconRaw in LOGOS ? { icon: iconRaw } : {}),
					...(meta ? { meta } : {}),
					...(metric ? { metric } : {}),
					...(severity ? { severity } : {}),
					...(frame !== undefined ? { frame } : {})
				};
				takenServices.add(tileName.toLowerCase());
				groups.set(group, [...(groups.get(group) ?? []), tile]);
			}
		}

		if (matchedKind) {
			const spec = sourceById(matchedKind);
			const apiUrl = isHttp(labels['preemdesk.api.url'])
				? text(labels['preemdesk.api.url'])
				: internalUrl || explicitHref;
			if (spec && apiUrl) {
				const alreadyConfigured = Object.entries(providers).some(
					([id, p]) => id === matchedKind || (text(p?.url) && text(p?.url) === apiUrl)
				);
				const needsSecret = spec.fields.some((f) => f.kind === 'secret' && f.required);
				const missingRequired = spec.fields.some(
					(f) => f.required && f.key !== 'url' && f.kind !== 'secret'
				);
				const title = text(labels['preemdesk.name']) || hint?.name || spec.name;

				if (!needsSecret && !missingRequired && !alreadyConfigured && spec.fields.some((f) => f.key === 'url')) {
					let id = matchedKind;
					for (let n = 2; id in providers; n += 1) id = `${matchedKind}-${n}`;
					/** @type {Record<string, any>} */
					const values = { url: matchedKind === 'node-exporter' ? `${apiUrl}/metrics` : apiUrl };
					if (spec.fields.some((f) => f.key === 'href') && explicitHref && explicitHref !== apiUrl) {
						values.href = explicitHref;
					}
					if (TLS_PORTS.has(preferredPort?.hostPort ?? 0) && spec.fields.some((f) => f.key === 'insecure')) {
						values.insecure = true;
					}
					providers[id] = values;
					sources.push({ id, kind: matchedKind, values, from: title, url: values.url });
				} else {
					apiHints.push({
						kind: matchedKind,
						name: title,
						url: apiUrl,
						href: explicitHref || apiUrl,
						container: containerName,
						configured: alreadyConfigured
					});
				}
			}
		}
	}

	return {
		services: [...groups].map(([group, items]) => ({ group, items })),
		sources,
		apiHints,
		notes
	};
}
