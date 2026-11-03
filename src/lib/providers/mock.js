/**
 * Données factices de la maquette, servies avec le contrat d'un vrai provider.
 * Un widget y reste tant que la config ne lui donne pas de source réelle.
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
		mem: '6 Go',
		cpu: 2,
		memPct: 80
	},
	{ id: '101', kind: 'LXC', name: 'Plex', ip: '.22', cores: 4, mem: '2 Go', cpu: 7, memPct: 20 },
	{ id: '102', kind: 'LXC', name: 'Docker', ip: '.23', cores: 6, mem: '16 Go', cpu: 9, memPct: 45 },
	{ id: '103', kind: 'LXC', name: 'MQTT', ip: '.24', cores: 1, mem: '512 Mo', cpu: 0, memPct: 4 },
	{
		id: '104',
		kind: 'LXC',
		name: 'AdGuard',
		ip: '.25',
		cores: 1,
		mem: '512 Mo',
		cpu: 4,
		memPct: 23
	},
	{ id: '105', kind: 'LXC', name: 'Caddy', ip: '.26', cores: 1, mem: '512 Mo', cpu: 1, memPct: 18 }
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
			{
				label: 'cpu temp',
				value: '54 °C',
				pct: 54,
				color: 'var(--acc)',
				history: series(32, (i) => 48 + 6 * Math.sin(i / 3) + (i % 11 === 0 ? 8 : 0))
			},
			{
				label: 'nvme temp',
				value: '52 °C',
				pct: 52,
				color: 'var(--acc)',
				history: series(32, (i) => 50 + 3 * Math.sin(i / 5))
			},
			{
				label: 'ram',
				value: '19.4 / 31 G',
				pct: 63,
				color: 'var(--sec)',
				history: series(32, (i) => 58 + 4 * Math.sin(i / 7))
			},
			{
				label: 'swap',
				value: '0 / 8 G',
				pct: 1,
				color: 'var(--acc)',
				history: series(32, () => 1)
			}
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
		times: series(48, (i) => Math.floor(Date.now() / 1000) - (47 - i) * 1800),
		note: 'swap 0 · swappiness 10'
	},
	flow: {
		routes: 'tunnel → conteneurs · LAN → AdGuard → Caddy',
		nodes: [
			{ id: 'wan', col: 1, row: 1, label: 'wan', name: 'INTERNET' },
			{ id: 'tunnel', col: 2, row: 1, label: 'tunnel · 8 routes', name: 'CLOUDFLARE', tone: 'sec' },
			{ id: 'lan', col: 1, row: 2, label: 'lan · routeur', name: 'MAISON' },
			{ id: 'dns', col: 2, row: 2, label: 'dns · .25', name: 'ADGUARD' },
			{ id: 'proxy', col: 3, row: 2, label: 'https · .26', name: 'CADDY', tone: 'acc' }
		],
		guests: GUESTS.map(({ id, name, ip }) => ({ id, name, ip })),
		links: [
			{ from: 'wan', to: 'tunnel', tone: 'sec', duration: 1.6, delay: 0 },
			{ from: 'tunnel', to: GUESTS[2].id, tone: 'sec', dashed: true, duration: 2.6, delay: 0.6 },
			{ from: 'lan', to: 'dns', tone: 'acc', duration: 1.4, delay: 0.2 },
			{ from: 'dns', to: 'proxy', tone: 'acc', duration: 1.4, delay: 0.9 },
			{ from: 'proxy', to: GUESTS[0].id, tone: 'acc', duration: 2, delay: 1.2 },
			{ from: 'proxy', to: GUESTS[1].id, tone: 'acc', duration: 2, delay: 0.4 },
			{ from: 'proxy', to: GUESTS[2].id, tone: 'acc', duration: 2, delay: 1.6 },
			{ from: 'proxy', to: GUESTS[4].id, tone: 'acc', duration: 2, delay: 0.8 }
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
		streams: [],
		idle: 'idle · 0 transcodage',
		upcoming: { source: 'radarr', title: 'Godzilla Minus Zero', when: 'en salle 03/11' }
	},
	cameras: {
		href: 'https://frigate.example.com',
		cams: [{ name: 'CAM-01' }, { name: 'CAM-02' }]
	},
	terminal: {
		host: 'root@pve-01',
		lines: Array.from({ length: 60 }, (_, i) => ({
			...FEED[i % FEED.length],
			ts: `01:${String(30 + Math.floor(i / 6)).padStart(2, '0')}:${String((i % 6) * 10).padStart(2, '0')}`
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
	releases: {
		days: Array.from({ length: 14 }, (_, i) => ({
			key: String(i),
			weekday: ['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'][i % 7],
			day: i + 3,
			month: 'nov',
			today: i === 0,
			items:
				i % 3 === 0
					? [{ title: 'Série S02E06', kind: 'series', ready: i === 0 }]
					: i % 5 === 0
						? [{ title: 'Film', kind: 'movie', ready: false }]
						: i % 4 === 0
							? [{ title: 'Animé S01E09', kind: 'anime', ready: false }]
							: []
		}))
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
			return [
				type,
				{ data: down ? null : DATA[type], status: down ? 'down' : 'ok', source: 'mock' }
			];
		})
	);
}
