import { t } from '#lib/i18n/t.js';

/**
 * Découverte réseau locale légère (côté LAN uniquement) :
 * - valide strictement les cibles privées IPv4 (RFC1918 + loopback, 254 hôtes max par scan)
 * - associe ports connus et signatures HTTP/TCP aux sources Preemdesk.
 */

const MAX_HOSTS = 254;

/** @type {{ port: number, tls?: boolean, path?: string, hints: string[] }[]} */
export const SCAN_PROBES = [
	{ port: 8006, tls: true, path: '/', hints: ['proxmox'] },
	{ port: 8007, tls: true, path: '/', hints: ['pbs'] },
	{ port: 8123, path: '/', hints: ['homeassistant'] },
	{ port: 8989, path: '/', hints: ['sonarr'] },
	{ port: 7878, path: '/', hints: ['radarr'] },
	{ port: 8686, path: '/', hints: ['lidarr'] },
	{ port: 9696, path: '/', hints: ['prowlarr'] },
	{ port: 5055, path: '/', hints: ['overseerr'] },
	{ port: 8096, path: '/System/Info/Public', hints: ['jellyfin', 'emby'] },
	{ port: 32400, path: '/identity', hints: ['plex'] },
	{ port: 9443, tls: true, path: '/', hints: ['portainer'] },
	{ port: 9000, path: '/', hints: ['portainer'] },
	{
		port: 8080,
		path: '/',
		hints: ['qbittorrent', 'sabnzbd', 'traefik', 'gatus', 'scrutiny', 'unifi']
	},
	{ port: 3000, path: '/', hints: ['adguard', 'wud', 'grafana'] },
	{ port: 3001, path: '/', hints: ['uptimekuma'] },
	{ port: 2283, path: '/api/server/ping', hints: ['immich'] },
	{ port: 5000, path: '/', hints: ['frigate', 'synology'] },
	{ port: 5001, tls: true, path: '/', hints: ['synology'] },
	{ port: 5380, path: '/', hints: ['technitium'] },
	{ port: 8090, path: '/', hints: ['beszel', 'silo'] },
	{ port: 9091, path: '/', hints: ['transmission'] },
	{ port: 8181, path: '/', hints: ['tautulli'] },
	{ port: 81, path: '/', hints: ['npm'] },
	{ port: 9100, path: '/metrics', hints: ['node-exporter'] },
	{ port: 61208, path: '/api/4/cpu', hints: ['glances'] },
	{ port: 13378, path: '/', hints: ['audiobookshelf'] },
	{ port: 80, path: '/', hints: ['pihole', 'adguard', 'shelly', 'unraid', 'openwrt', 'nextcloud'] },
	{ port: 443, tls: true, path: '/', hints: ['truenas', 'unraid', 'opnsense', 'unifi', 'pihole'] },
	{ port: 3493, hints: ['nut'] },
	{ port: 3551, hints: ['apcupsd'] },
	{ port: 7125, path: '/server/info', hints: ['moonraker'] },
	{ port: 8384, path: '/', hints: ['syncthing'] },
	{ port: 11434, path: '/', hints: ['ollama'] },
	{ port: 5678, path: '/', hints: ['n8n'] },
	{ port: 9898, path: '/', hints: ['backrest'] },
	{ port: 51515, tls: true, path: '/', hints: ['kopia'] },
	{ port: 8200, path: '/', hints: ['duplicati'] },
	{ port: 51821, path: '/', hints: ['wgeasy'] },
	{ port: 8443, tls: true, path: '/1.0', hints: ['incus'] }
];

export const SCAN_PORTS = [...new Set(SCAN_PROBES.map((p) => p.port))];

/** @param {string} ip */
function ipv4ToInt(ip) {
	const parts = ip.split('.');
	if (parts.length !== 4) return null;
	let value = 0;
	for (const part of parts) {
		if (!/^\d{1,3}$/.test(part)) return null;
		const n = Number(part);
		if (n < 0 || n > 255) return null;
		value = ((value << 8) | n) >>> 0;
	}
	return value;
}

/** @param {number} n */
function intToIpv4(n) {
	return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
}

/**
 * Seules les plages IPv4 privées (RFC1918) et loopback peuvent être sondées.
 * @param {number} n
 */
export function isPrivateIpv4Int(n) {
	const a = (n >>> 24) & 255;
	const b = (n >>> 16) & 255;
	return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

/**
 * Analyse une cible utilisateur (`192.168.1.0/24`, `192.168.1.10-40`, `192.168.1.10, 192.168.1.20`).
 * Refuse toute IP publique ou plage dépassant 254 hôtes.
 * @param {unknown} input
 * @returns {{ hosts: string[], error?: string }}
 */
export function parseScanTargets(input) {
	const raw = String(input ?? '').trim();
	if (!raw)
		return {
			hosts: [],
			error: t('Indique une adresse IP ou un sous-réseau /24 (ex. 192.168.1.0/24).')
		};

	/** @type {Set<string>} */
	const hosts = new Set();
	for (const token of raw.split(/[\s,;]+/).filter(Boolean)) {
		const cidr = /^(\d+\.\d+\.\d+\.\d+)\/(\d{1,2})$/.exec(token);
		if (cidr) {
			const base = ipv4ToInt(cidr[1]);
			const prefix = Number(cidr[2]);
			if (base === null || prefix < 24 || prefix > 32) {
				return {
					hosts: [],
					error: t('Plage refusée ({token}) : masque /24 à /32 uniquement (254 hôtes max).', {
						token
					})
				};
			}
			const size = 2 ** (32 - prefix);
			const mask = prefix === 0 ? 0 : (~0 << (32 - prefix)) >>> 0;
			const network = (base & mask) >>> 0;
			const start = prefix === 32 ? 0 : 1;
			const end = prefix === 32 ? 0 : size - 2;
			for (let i = start; i <= end; i += 1) {
				const addr = (network + i) >>> 0;
				if (!isPrivateIpv4Int(addr)) {
					return {
						hosts: [],
						error: t('Adresse hors réseau privé refusée ({addr}).', { addr: intToIpv4(addr) })
					};
				}
				hosts.add(intToIpv4(addr));
			}
			continue;
		}

		const range = /^(\d+\.\d+\.\d+)\.(\d{1,3})-(\d{1,3})$/.exec(token);
		if (range) {
			const lo = Number(range[2]);
			const hi = Number(range[3]);
			if (lo > hi || hi > 255) {
				return { hosts: [], error: t('Plage invalide ({token}).', { token }) };
			}
			for (let last = lo; last <= hi; last += 1) {
				const addr = ipv4ToInt(`${range[1]}.${last}`);
				if (addr === null || !isPrivateIpv4Int(addr)) {
					return {
						hosts: [],
						error: t('Adresse hors réseau privé refusée ({range}.{last}).', {
							range: range[1],
							last
						})
					};
				}
				hosts.add(`${range[1]}.${last}`);
			}
			continue;
		}

		const single = ipv4ToInt(token);
		if (single === null) {
			return {
				hosts: [],
				error: t('Cible illisible ({token}) : attendu IPv4, IP-fin ou CIDR /24.', { token })
			};
		}
		if (!isPrivateIpv4Int(single)) {
			return {
				hosts: [],
				error: t('Adresse publique refusée ({token}) : LAN privé uniquement.', { token })
			};
		}
		hosts.add(token);

		if (hosts.size > MAX_HOSTS) {
			return {
				hosts: [],
				error: t("Trop d'adresses ({size} > {MAX_HOSTS}).", { size: hosts.size, MAX_HOSTS })
			};
		}
	}

	if (hosts.size > MAX_HOSTS) {
		return {
			hosts: [],
			error: t("Trop d'adresses ({size} > {MAX_HOSTS}).", { size: hosts.size, MAX_HOSTS })
		};
	}
	return { hosts: [...hosts] };
}

/**
 * Empreinte d'un service HTTP à partir du port, des en-têtes et d'un extrait de réponse.
 * @param {{ host: string, port: number, tls: boolean, status: number, headers?: Record<string, string>, body?: string }} sample
 * @returns {{ kind: string | null, name: string, url: string, group: string, note: string }}
 */
export function fingerprintHttp(sample) {
	const scheme = sample.tls ? 'https' : 'http';
	const defaultPort =
		(scheme === 'http' && sample.port === 80) || (scheme === 'https' && sample.port === 443);
	const url = `${scheme}://${sample.host}${defaultPort ? '' : `:${sample.port}`}`;
	const body = String(sample.body ?? '');
	const title = /<title[^>]*>([^<]{1,80})<\/title>/i.exec(body)?.[1]?.trim() ?? '';
	const server =
		Object.entries(sample.headers ?? {})
			.find(([k]) => k.toLowerCase() === 'server')?.[1]
			?.toLowerCase() ?? '';
	const text = `${title}\n${server}\n${body.slice(0, 2500)}`.toLowerCase();

	/** @param {string | null} kind @param {string} name @param {string} group @param {string} note */
	const hit = (kind, name, group, note) => ({
		kind,
		name,
		url,
		group: t(group),
		note
	});

	if (
		sample.port === 8006 ||
		text.includes('proxmox virtual environment') ||
		text.includes('pve-manager')
	) {
		return hit('proxmox', 'Proxmox VE', 'Infrastructure', `HTTP ${sample.status}`);
	}
	if (sample.port === 8007 || text.includes('proxmox backup server')) {
		return hit('pbs', 'Proxmox Backup Server', 'Infrastructure', `HTTP ${sample.status}`);
	}
	if (
		sample.port === 8123 ||
		text.includes('home assistant') ||
		text.includes('/frontend_latest/')
	) {
		return hit('homeassistant', 'Home Assistant', 'Maison', `HTTP ${sample.status}`);
	}
	if (sample.port === 8989 || /\bsonarr\b/.test(text)) {
		return hit('sonarr', 'Sonarr', 'Médias', `HTTP ${sample.status}`);
	}
	if (sample.port === 7878 || /\bradarr\b/.test(text)) {
		return hit('radarr', 'Radarr', 'Médias', `HTTP ${sample.status}`);
	}
	if (sample.port === 8686 || /\blidarr\b/.test(text)) {
		return hit('lidarr', 'Lidarr', 'Médias', `HTTP ${sample.status}`);
	}
	if (sample.port === 9696 || /\bprowlarr\b/.test(text)) {
		return hit('prowlarr', 'Prowlarr', 'Médias', `HTTP ${sample.status}`);
	}
	if (sample.port === 5055 || /overseerr|jellyseerr|\bseerr\b/.test(text)) {
		return hit('overseerr', 'Seerr', 'Médias', `HTTP ${sample.status}`);
	}
	// Son titre exact : « silo » seul se lit dans trop de pages.
	if (title.toLowerCase() === 'silo') {
		return hit('silo', 'Silo', 'Médias', `HTTP ${sample.status}`);
	}
	if (text.includes('jellyfin')) {
		return hit('jellyfin', 'Jellyfin', 'Médias', `HTTP ${sample.status}`);
	}
	if (text.includes('emby')) {
		return hit('emby', 'Emby', 'Médias', `HTTP ${sample.status}`);
	}
	if (sample.port === 8096) {
		return hit('jellyfin', 'Jellyfin / Emby', 'Médias', `HTTP ${sample.status}`);
	}
	if (sample.port === 32400 || text.includes('mediacontainer') || text.includes('plex')) {
		return hit('plex', 'Plex', 'Médias', `HTTP ${sample.status}`);
	}
	if (sample.port === 9000 && (text.includes('minio') || server.includes('minio'))) {
		return hit('minio', 'MinIO S3', 'Infrastructure', `HTTP ${sample.status}`);
	}
	if (sample.port === 9443 || sample.port === 9000 || text.includes('portainer')) {
		return hit('portainer', 'Portainer', 'Infrastructure', `HTTP ${sample.status}`);
	}
	if (
		sample.port === 7125 ||
		text.includes('moonraker') ||
		text.includes('mainsail') ||
		text.includes('fluidd')
	) {
		return hit('moonraker', 'Klipper (Moonraker)', 'Maison', `HTTP ${sample.status}`);
	}
	if (sample.port === 8384 || text.includes('syncthing')) {
		return hit('syncthing', 'Syncthing', 'Infrastructure', `HTTP ${sample.status}`);
	}
	if (sample.port === 11434 || text.includes('ollama is running')) {
		return hit('ollama', 'Ollama', 'Outils', `HTTP ${sample.status}`);
	}
	if (sample.port === 5678 || text.includes('n8n')) {
		return hit('n8n', 'n8n', 'Outils', `HTTP ${sample.status}`);
	}
	if (sample.port === 9898 || text.includes('backrest')) {
		return hit('backrest', 'Backrest', 'Infrastructure', `HTTP ${sample.status}`);
	}
	if (sample.port === 51515 || text.includes('kopia')) {
		return hit('kopia', 'Kopia', 'Infrastructure', `HTTP ${sample.status}`);
	}
	if (sample.port === 8200 || text.includes('duplicati')) {
		return hit('duplicati', 'Duplicati', 'Infrastructure', `HTTP ${sample.status}`);
	}
	if (sample.port === 51821 || text.includes('wg-easy')) {
		return hit('wgeasy', 'WireGuard (wg-easy)', 'Réseau', `HTTP ${sample.status}`);
	}
	if (sample.port === 8443 || text.includes('incus') || text.includes('"server_name"')) {
		return hit('incus', 'Incus / LXD', 'Infrastructure', `HTTP ${sample.status}`);
	}
	if (sample.port === 2283 || text.includes('"res":"pong"') || text.includes('immich')) {
		return hit('immich', 'Immich', 'Médias', `HTTP ${sample.status}`);
	}
	if (sample.port === 5380 || text.includes('technitium')) {
		return hit('technitium', 'Technitium DNS', 'Réseau', `HTTP ${sample.status}`);
	}
	if (sample.port === 3001 || text.includes('uptime kuma')) {
		return hit('uptimekuma', 'Uptime Kuma', 'Infrastructure', `HTTP ${sample.status}`);
	}
	if (sample.port === 8090 || text.includes('beszel')) {
		return hit('beszel', 'Beszel', 'Infrastructure', `HTTP ${sample.status}`);
	}
	if (
		sample.port === 9100 ||
		text.includes('node_cpu_seconds_total') ||
		text.includes('go_goroutines')
	) {
		return {
			kind: 'node-exporter',
			name: 'Node Exporter',
			url: `${url}/metrics`,
			group: 'Infrastructure',
			note: 'Prometheus /metrics'
		};
	}
	if (sample.port === 61208 || (text.includes('"total"') && text.includes('"user"'))) {
		return hit('glances', 'Glances', 'Infrastructure', `HTTP ${sample.status}`);
	}
	if (sample.port === 13378 || text.includes('audiobookshelf')) {
		return hit('audiobookshelf', 'Audiobookshelf', 'Médias', `HTTP ${sample.status}`);
	}
	if (sample.port === 8181 || text.includes('tautulli')) {
		return hit('tautulli', 'Tautulli', 'Médias', `HTTP ${sample.status}`);
	}
	if (sample.port === 81 || text.includes('nginx proxy manager')) {
		return hit('npm', 'Nginx Proxy Manager', 'Réseau', `HTTP ${sample.status}`);
	}
	if (sample.port === 9091 || text.includes('transmission')) {
		return hit('transmission', 'Transmission', 'Médias', `HTTP ${sample.status}`);
	}
	if (text.includes('adguard')) {
		return hit('adguard', 'AdGuard Home', 'Réseau', `HTTP ${sample.status}`);
	}
	if (text.includes('pi-hole') || text.includes('pihole')) {
		return hit('pihole', 'Pi-hole', 'Réseau', `HTTP ${sample.status}`);
	}
	if (text.includes('qbittorrent')) {
		return hit('qbittorrent', 'qBittorrent', 'Médias', `HTTP ${sample.status}`);
	}
	if (text.includes('sabnzbd')) {
		return hit('sabnzbd', 'SABnzbd', 'Médias', `HTTP ${sample.status}`);
	}
	if (text.includes('traefik')) {
		return hit('traefik', 'Traefik', 'Réseau', `HTTP ${sample.status}`);
	}
	if (text.includes('gatus')) {
		return hit('gatus', 'Gatus', 'Infrastructure', `HTTP ${sample.status}`);
	}
	if (text.includes('scrutiny')) {
		return hit('scrutiny', 'Scrutiny', 'Infrastructure', `HTTP ${sample.status}`);
	}
	if (text.includes('frigate') || sample.port === 5000) {
		if (text.includes('synology') || sample.port === 5001) {
			return hit('synology', 'Synology DSM', 'Infrastructure', `HTTP ${sample.status}`);
		}
		if (text.includes('frigate') || sample.port === 5000) {
			return hit('frigate', 'Frigate', 'Maison', `HTTP ${sample.status}`);
		}
	}
	if (sample.port === 5001 || text.includes('synology') || text.includes('diskstation')) {
		return hit('synology', 'Synology DSM', 'Infrastructure', `HTTP ${sample.status}`);
	}
	if (text.includes('shelly') || text.includes('"sys":{"mac"')) {
		return hit('shelly', 'Shelly', 'Maison', `HTTP ${sample.status}`);
	}
	if (text.includes('unraid')) {
		return hit('unraid', 'Unraid', 'Infrastructure', `HTTP ${sample.status}`);
	}
	if (text.includes('truenas')) {
		return hit('truenas', 'TrueNAS', 'Infrastructure', `HTTP ${sample.status}`);
	}
	if (text.includes('opnsense')) {
		return hit('opnsense', 'OPNsense', 'Réseau', `HTTP ${sample.status}`);
	}
	if (text.includes('freebox') || text.includes('mafreebox')) {
		return hit('freebox', 'Freebox OS', 'Réseau', `HTTP ${sample.status}`);
	}
	if (text.includes('luci') || text.includes('openwrt')) {
		return hit('openwrt', 'OpenWrt', 'Réseau', `HTTP ${sample.status}`);
	}
	if (text.includes('unifi')) {
		return hit('unifi', 'UniFi', 'Réseau', `HTTP ${sample.status}`);
	}
	if (text.includes('grafana')) {
		return hit(null, 'Grafana', 'Infrastructure', `HTTP ${sample.status}`);
	}
	if (sample.port === 3000) {
		return hit('adguard', 'AdGuard / App :3000', 'Réseau', title || `HTTP ${sample.status}`);
	}
	if (sample.port === 8080) {
		return hit(null, title || `Service :8080`, 'Services', `HTTP ${sample.status}`);
	}
	return hit(null, title || `Service :${sample.port}`, 'Services', `HTTP ${sample.status}`);
}

/**
 * Associe chaque découverte aux sources déjà configurées ou tuiles existantes.
 * @param {Array<{ kind: string | null, name: string, url: string, host: string, port: number, group: string, note: string }>} findings
 * @param {{ services: string[], providers: Record<string, any> }} context
 */
export function annotateFindings(findings, context) {
	const existingTiles = new Set(context.services.map((name) => name.toLowerCase()));
	const existingUrls = Object.values(context.providers)
		.map((p) =>
			String(p?.url ?? '')
				.replace(/\/+$/, '')
				.toLowerCase()
		)
		.filter(Boolean);
	const existingKinds = new Set(Object.keys(context.providers));

	const annotated = findings.map((item) => {
		const cleanUrl = item.url.replace(/\/+$/, '').toLowerCase();
		const exactUrl = existingUrls.includes(cleanUrl);
		const configured =
			exactUrl ||
			(item.kind === 'freebox' && existingKinds.has('freebox')) ||
			Boolean(
				item.kind && existingKinds.has(item.kind) && existingUrls.some((u) => u.includes(item.host))
			);
		const tileExists = existingTiles.has(item.name.toLowerCase());
		return {
			...item,
			configured,
			exactUrl,
			tileExists
		};
	});

	// Déduplique un même service répondant à la fois en HTTP (80) et HTTPS (443) sur le même hôte.
	/** @type {Map<string, any>} */
	const best = new Map();
	for (const item of annotated) {
		const key = `${item.host}::${item.kind ?? item.name.toLowerCase()}`;
		const prev = best.get(key);
		if (!prev) {
			best.set(key, item);
			continue;
		}
		const score = (/** @type {any} */ entry) =>
			(entry.exactUrl ? 4 : 0) +
			(entry.configured ? 2 : 0) +
			(entry.url.startsWith('https://') ? 1 : 0);
		if (score(item) > score(prev)) best.set(key, item);
	}
	return [...best.values()].map(({ exactUrl: _exact, ...item }) => item);
}
