/**
 * Données factices de la maquette, servies avec le contrat d'un vrai provider.
 * Chaque provider réel (P1, P2) remplacera son entrée ici.
 */

/**
 * @param {number} n
 * @param {(i: number) => number} f
 */
const series = (n, f) => Array.from({ length: n }, (_, i) => f(i));

let seed = 7;
const spark = () =>
	series(16, () => {
		seed = (seed * 9301 + 49297) % 233280;
		return 20 + 60 * (seed / 233280);
	});

/**
 * @param {string} name
 * @param {string} mono
 * @param {string} meta
 * @param {string} sub
 * @param {string} group
 * @param {'up' | 'warn' | 'off'} [state]
 */
const service = (name, mono, meta, sub, group, state = 'up') => ({
	name,
	mono,
	meta,
	group,
	state,
	href: sub.includes('://') ? sub : `https://${sub}.example.com`,
	spark: spark()
});

const GUESTS = [
	{
		id: '100',
		kind: 'VM',
		name: 'Home Assistant',
		ip: '.21',
		cores: 2,
		mem: '6 G',
		cpu: 2,
		memPct: 80
	},
	{ id: '101', kind: 'LXC', name: 'Plex', ip: '.22', cores: 4, mem: '2 G', cpu: 7, memPct: 20 },
	{ id: '102', kind: 'LXC', name: 'Docker', ip: '.23', cores: 6, mem: '16 G', cpu: 9, memPct: 45 },
	{ id: '103', kind: 'LXC', name: 'MQTT', ip: '.24', cores: 1, mem: '512 M', cpu: 0, memPct: 4 },
	{
		id: '104',
		kind: 'LXC',
		name: 'AdGuard',
		ip: '.25',
		cores: 1,
		mem: '512 M',
		cpu: 4,
		memPct: 23
	},
	{ id: '105', kind: 'LXC', name: 'Caddy', ip: '.26', cores: 1, mem: '512 M', cpu: 1, memPct: 18 }
];

/** @type {{ kind: string, text: string }[]} */
const FEED = [
	{ kind: 'cmd', text: '# pct list' },
	{
		kind: 'muted',
		text: '100 haos · 101 plex · 102 docker · 103 mqtt · 104 adguard · 105 proxy — running'
	},
	{ kind: 'ok', text: '[caddy] tls: certificate *.example.com OK' },
	{ kind: 'info', text: '[adguard] 34414 queries · 4963 blocked' },
	{ kind: 'alert', text: '[frigate] event: person · cam-01 · score 0.86' },
	{ kind: 'ok', text: '[cloudflared] tunnel homelab-tunnel · 4 conns healthy' },
	{ kind: 'info', text: '[gluetun] vpn · port forward OK' },
	{ kind: 'cmd', text: '# pressure io' },
	{ kind: 'muted', text: 'some avg10=0.11 avg60=0.38 — nominal' },
	{ kind: 'cmd', text: '[qbittorrent] 9 torrents stalledDL > 90j' },
	{ kind: 'info', text: '[sonarr] 334 wanted · 232 queued' },
	{ kind: 'muted', text: '[unraid] array started · 14.5T used / 7.48T free' },
	{ kind: 'cmd', text: '# systemctl is-active caddy' },
	{ kind: 'ok', text: 'active' }
];

/** @type {Record<string, unknown>} */
const DATA = {
	node: {
		name: 'NODE-01',
		spec: '6c/12t · 31 Go · Proxmox VE',
		uptime: '12j 06h',
		cpu: 13,
		ram: 63,
		metrics: [
			{ label: 'cpu temp', value: '54 °C', pct: 54, color: 'var(--color-yellow)', warn: true },
			{ label: 'nvme temp', value: '52 °C', pct: 52, color: 'var(--acc)' },
			{ label: 'ram', value: '19.4 / 31 G', pct: 63, color: 'var(--sec)' },
			{ label: 'swap', value: '0 / 8 G', pct: 1, color: 'var(--acc)' }
		],
		net: '↓ 3 MB/s · ↑ 143 kB/s',
		pressure: 'load 0.07 · io 3.3%'
	},
	guests: { href: 'https://pve.example.com', guests: GUESTS },
	storage: {
		note: 'trim dim. 04:30',
		volumes: [
			{ name: 'local-lvm · NVMe', value: '58 % · usure 27 %', pct: 58, color: 'var(--acc)' },
			{ name: 'NAS-01 · array', value: '14.5 / 22 To', pct: 66, color: 'var(--sec)' },
			{ name: 'ssd-backup', value: '31 / 146 Go', pct: 21, color: 'var(--acc)' }
		]
	},
	counters: {
		items: [
			{ label: 'films', value: '543', sub: 'radarr · 9 wanted', color: 'var(--acc)' },
			{ label: 'séries', value: '118', sub: 'sonarr · 334 wanted', color: 'var(--acc)' },
			{ label: 'albums', value: '586', sub: 'lidarr', color: 'var(--sec)' },
			{ label: 'livres audio', value: '622', sub: 'audiobookshelf', color: 'var(--sec)' },
			{
				label: 'requêtes',
				value: '140',
				sub: 'overseerr · 0 en attente',
				color: 'var(--color-bright)'
			}
		]
	},
	services: {
		services: [
			service('Plex', 'PX', '0 stream · 543 films', 'plex', 'medias'),
			service('Tautulli', 'TT', 'idle', 'tautulli', 'medias'),
			service('Overseerr', 'OV', '0 attente · 160 ok', 'overseerr', 'medias'),
			service('Radarr', 'RD', '9 wanted · 399', 'radarr', 'medias'),
			service('Sonarr', 'SN', '334 wanted · 112', 'sonarr', 'medias'),
			service('Lidarr', 'LD', 'nightly', 'lidarr', 'medias'),
			service('Prowlarr', 'PW', '400 grabs', 'prowlarr', 'medias'),
			service('qBittorrent', 'QB', '9 bloqués · ↑714 kB/s', 'qbit', 'medias', 'warn'),
			service('DroppedNeedle', 'DN', 'config requise', 'musicseerr', 'medias', 'warn'),
			service('slskd', 'SK', 'via vpn', 'slskd', 'medias'),
			service('Home Assistant', 'HA', '1/6 lumières · 29/36', 'ha', 'maison'),
			service('Frigate', 'FG', '2 caméras', 'frigate', 'maison'),
			service('Unraid NAS-01', 'UR', 'cpu 1 % · 7.48 T libres', 'unraid', 'maison'),
			service('Minecraft BE', 'MC', 'offline', 'unraid', 'maison', 'off'),
			service('Proxmox', 'PV', 'pve-01', 'pve', 'infra'),
			service('Portainer', 'PT', '29 running', 'portainer', 'infra'),
			service('AdGuard', 'AG', '34 414 req', 'adguard', 'infra'),
			service('Caddy', 'CD', '27 routes', 'caddy', 'infra'),
			service('Cloudflare', 'CF', 'healthy', 'https://one.dash.cloudflare.com', 'infra'),
			service('Audiobookshelf', 'AB', '622 livres', 'audiobook', 'outils'),
			service('Calibre', 'CW', 'ebooks', 'calibre', 'outils'),
			service('n8n', 'N8', 'workflows', 'n8n', 'outils'),
			service('MeTube', 'MT', 'yt-dlp', 'metube', 'outils'),
			service('Fitness', 'FT', 'pocketbase', 'fit', 'outils'),
			service('Homepage', 'HP', 'legacy', 'home', 'outils')
		]
	},
	traffic: {
		cpu: series(
			48,
			(i) => 8 + 4 * Math.sin(i / 3) + (i === 20 || i === 34 ? 14 : 0) + (i % 7 === 0 ? 5 : 0)
		),
		ram: series(48, (i) => 58 + 4 * Math.sin(i / 9) + (i > 40 ? 3 : 0)),
		io: series(48, (i) =>
			i === 21 ? 81 : i === 22 ? 33 : i === 35 ? 85 : i === 36 ? 28 : i % 5 === 0 ? 9 : 4
		),
		peak: { value: '84 %', when: 'à 14:00 · 17:00' },
		note: 'swap 0 · swappiness 10'
	},
	flow: {
		routes: 'tunnel → conteneurs · LAN → AdGuard → Caddy',
		nodes: [
			{ x: 8, y: 22, label: 'wan', name: 'INTERNET' },
			{ x: 30, y: 22, label: 'tunnel · 8 routes', name: 'CLOUDFLARE', tone: 'sec' },
			{ x: 8, y: 78, label: 'lan · routeur', name: 'MAISON' },
			{ x: 30, y: 78, label: 'dns · .25', name: 'ADGUARD' },
			{ x: 55, y: 78, label: 'https · .26', name: 'CADDY', tone: 'acc' }
		],
		guests: GUESTS.map(({ id, name, ip }, i) => ({ id, name, ip, x: 84, y: 12 + i * 15 })),
		links: [
			{ x1: 8, y1: 22, x2: 30, y2: 22, tone: 'sec' },
			{ x1: 30, y1: 22, x2: 84, y2: 42, tone: 'sec', dashed: true },
			{ x1: 8, y1: 78, x2: 30, y2: 78, tone: 'acc' },
			{ x1: 30, y1: 78, x2: 55, y2: 78, tone: 'acc' },
			{ x1: 55, y1: 78, x2: 84, y2: 12, tone: 'acc', soft: true },
			{ x1: 55, y1: 78, x2: 84, y2: 27, tone: 'acc', soft: true },
			{ x1: 55, y1: 78, x2: 84, y2: 42, tone: 'acc', soft: true },
			{ x1: 55, y1: 78, x2: 84, y2: 72, tone: 'acc', soft: true }
		],
		packets: [
			{ x1: 8, y1: 22, x2: 30, y2: 22, duration: 1.6, delay: 0, tone: 'sec' },
			{ x1: 30, y1: 22, x2: 84, y2: 42, duration: 2.4, delay: 0.6, tone: 'sec' },
			{ x1: 8, y1: 78, x2: 30, y2: 78, duration: 1.4, delay: 0.2, tone: 'acc' },
			{ x1: 30, y1: 78, x2: 55, y2: 78, duration: 1.4, delay: 0.9, tone: 'acc' },
			{ x1: 55, y1: 78, x2: 84, y2: 12, duration: 2, delay: 1.2, tone: 'acc' },
			{ x1: 55, y1: 78, x2: 84, y2: 27, duration: 2, delay: 0.4, tone: 'acc' },
			{ x1: 55, y1: 78, x2: 84, y2: 42, duration: 2, delay: 1.6, tone: 'acc' },
			{ x1: 55, y1: 78, x2: 84, y2: 72, duration: 2, delay: 0.8, tone: 'acc' }
		]
	},
	diagram: {
		subnet: '192.168.1.0/24 · 1 GbE',
		wan: { label: 'wan', name: 'Cloudflare', meta: 'tunnel · 8 routes' },
		router: { label: 'box · .1', name: 'Routeur', meta: 'fw ipv6 on · dhcp .100–.200' },
		host: { label: 'proxmox · .10', name: 'PVE-01', meta: '6c/12t · 32 G · nvme + ssd' },
		guests: GUESTS,
		link: { top: 'NFS ×5', bottom: 'v4.2' },
		nas: {
			label: 'nas · .20',
			name: 'NAS-01 UNRAID',
			pct: 66,
			shares: ['media · cameras', 'Backup · calibre', 'docker · 7.48 T libres']
		}
	},
	'plex-now': {
		source: 'tautulli',
		stream: null,
		idle: 'idle · 0 transcodage · iGPU prêt',
		upcoming: { source: 'radarr', title: 'Godzilla Minus Zero', when: 'en salle 03/11' }
	},
	cameras: {
		href: 'https://frigate.example.com',
		cams: [{ name: 'CAM-01' }, { name: 'CAM-02' }]
	},
	terminal: {
		host: 'root@pve-01',
		lines: FEED.slice(0, 10).map((line, i) => ({
			...line,
			ts: `01:40:${String(10 + i * 3).padStart(2, '0')}`
		})),
		feed: FEED
	},
	alerts: {
		alerts: [
			{
				title: '9 téléchargements bloqués depuis 3 mois',
				meta: 'qbittorrent · stalledDL · Titre A, Titre B…',
				href: 'https://qbit.example.com'
			},
			{
				title: 'DroppedNeedle attend sa configuration',
				meta: 'slskd + bibliothèque + clé api',
				href: 'https://musicseerr.example.com'
			}
		]
	},
	network: {
		state: 'secure',
		checks: [
			{ name: 'Tunnel Cloudflare', meta: '8 routes' },
			{ name: 'Caddy · wildcard', meta: 'let’s encrypt' },
			{ name: 'AdGuard v4 + v6', meta: '.25' },
			{ name: 'Pare-feu IPv6', meta: 'routeur' },
			{ name: 'VPN gluetun ×2', meta: 'wireguard' }
		],
		stats: [
			{ label: 'dns 24h', value: '34 414', color: 'var(--acc)' },
			{ label: 'bloquées', value: '14.4%', color: 'var(--color-pink)' },
			{ label: 'latence', value: '49 ms', color: 'var(--sec)' }
		]
	},
	calendar: {
		month: 'nov',
		items: [
			{ day: '03', title: 'Godzilla Minus Zero', source: 'radarr · en salle' },
			{ day: '05', title: 'Série S02E06', source: 'sonarr' },
			{ day: '07', title: 'Film', source: 'radarr' },
			{ day: '10', title: 'Série S01E09', source: 'sonarr' },
			{ day: '12', title: 'Film', source: 'radarr' }
		]
	},
	ticker: {
		items: [
			'caddy · cert *.example.com valide',
			'cloudflared · homelab-tunnel · 8 routes · healthy',
			'unraid NAS-01 · array started · 7.48 To libres',
			'minecraft bedrock · offline',
			'prowlarr · 400 grabs · 0 échec',
			'backups · dim. 05:00 → NAS + SSD'
		]
	}
};

/**
 * @param {string[]} types
 * @param {Set<string>} [offline] Sources simulées hors ligne, pour vérifier cet état.
 * @returns {Record<string, { data: any, status: 'ok' | 'down' }>}
 */
export function fetchMockWidgets(types, offline = new Set()) {
	return Object.fromEntries(
		types.map((type) => {
			const down = offline.has(type) || !(type in DATA);
			return [type, { data: down ? null : DATA[type], status: down ? 'down' : 'ok' }];
		})
	);
}
