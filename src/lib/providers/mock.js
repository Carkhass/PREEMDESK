import { dayKey } from '#lib/format.js';
import { buildGraph } from './graph.js';
import { mapUps } from './nut.js';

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

const DEMO_GRAPH = buildGraph(
	{
		nodes: [
			{ id: 'internet', kind: 'internet', name: 'INTERNET' },
			{ id: 'router', kind: 'router', name: 'ROUTEUR', ip: '192.168.1.1' },
			{ id: 'home', kind: 'clients', name: 'MAISON', label: '12 appareils' },
			{ id: 'tunnel', kind: 'tunnel', name: 'CLOUDFLARE', label: '8 routes' },
			{ id: 'proxy', kind: 'proxy', name: 'CADDY', guest: '105' },
			{ id: 'dns', kind: 'dns', name: 'ADGUARD', guest: '104' },
			{ id: 'mqtt', kind: 'broker', name: 'MOSQUITTO', guest: '103' },
			{ id: 'nas', kind: 'nas', name: 'NAS-01', ip: '192.168.1.20', volume: 'nas' },
			{ id: 'vpn-torrents', kind: 'vpn', name: 'GLUETUN', label: 'qbittorrent, prowlarr +1' },
			{ id: 'vpn-soulseek', kind: 'vpn', name: 'GLUETUN-SLSKD', label: 'slskd' },
			{ id: 'cams', kind: 'device', name: 'CAMÉRAS ×2' }
		],
		links: [
			{ from: 'internet', to: 'tunnel', kind: 'tunnel' },
			{ from: 'tunnel', to: '102', kind: 'tunnel', label: '8 routes' },
			{ from: 'home', to: 'dns', kind: 'dns', label: 'résolution' },
			{ from: 'home', to: 'proxy', kind: 'https', metric: 'demo.home' },
			{ from: 'proxy', to: '102', kind: 'https', metric: 'demo.docker' },
			{ from: 'proxy', to: '100', kind: 'https', metric: 'demo.ha' },
			{ from: 'proxy', to: '101', kind: 'https', metric: 'demo.plex' },
			{ from: 'proxy', to: 'nas', kind: 'https' },
			{ from: 'host', to: 'nas', kind: 'storage', label: 'NFS' },
			{ from: 'host', to: 'nas', kind: 'backup', label: 'dim. 05:00' },
			{ from: 'dns', to: 'internet', kind: 'dns', label: 'amont', views: ['sortant'] },
			{ from: '102', to: 'vpn-torrents', kind: 'vpn', metric: 'demo.up' },
			{ from: 'vpn-torrents', to: 'internet', kind: 'vpn', metric: 'demo.up' },
			{
				from: 'internet',
				to: 'vpn-torrents',
				kind: 'vpn',
				metric: 'demo.down',
				views: ['entrant']
			},
			{ from: 'vpn-torrents', to: '102', kind: 'vpn', metric: 'demo.down', views: ['entrant'] },
			{ from: '102', to: 'vpn-soulseek', kind: 'vpn', metric: 'demo.up2' },
			{ from: 'vpn-soulseek', to: 'internet', kind: 'vpn', metric: 'demo.up2' },
			{
				from: 'internet',
				to: 'vpn-soulseek',
				kind: 'vpn',
				metric: 'demo.down2',
				views: ['entrant']
			},
			{ from: 'vpn-soulseek', to: '102', kind: 'vpn', metric: 'demo.down2', views: ['entrant'] },
			{ from: 'cams', to: '102', kind: 'rtsp', label: 'frigate' },
			{ from: '100', to: 'mqtt', kind: 'mqtt' },
			{ from: '102', to: 'mqtt', kind: 'mqtt' }
		]
	},
	{
		hasHost: true,
		hostName: 'PVE-01',
		hostIp: '192.168.1.10',
		node: { name: 'PVE-01', cpu: 9, ram: 61 },
		guests: [
			['100', 'VM', 'home-assistant', 2, 80],
			['101', 'LXC', 'plex', 8, 34],
			['102', 'LXC', 'docker', 13, 72],
			['103', 'LXC', 'mqtt', 1, 12],
			['104', 'LXC', 'adguard', 3, 22],
			['105', 'LXC', 'caddy', 1, 9]
		].map(([id, kind, name, cpu, memPct]) => ({ id, kind, name, cpu, memPct, status: 'running' })),
		addresses: {
			100: '192.168.1.21',
			101: '192.168.1.22',
			102: '192.168.1.23',
			103: '192.168.1.24',
			104: '192.168.1.25',
			105: '192.168.1.26'
		},
		volumes: [{ name: 'nas', pct: 66, value: '13,2 To / 20 To' }],
		measures: {
			'demo.home': 420000,
			'demo.docker': 297000,
			'demo.ha': 86000,
			'demo.plex': 12000,
			'demo.up': 420000,
			'demo.down': 8300000,
			'demo.up2': 52000,
			'demo.down2': 96000
		}
	}
);

/** @type {Record<string, unknown>} */
const DATA = {
	node: {
		name: 'NODE-01',
		spec: 'Proxmox VE · 6c/12t · 31 Go',
		uptime: '12j 06h',
		cpu: 13,
		ram: 63,
		ramDetail: '19.4/31 G',
		cores: [22, 4, 9, 31, 6, 12, 3, 18, 7, 41, 5, 2],
		ramParts: [
			{ name: 'media', bytes: 6.2e9, kind: 'guest' },
			{ name: 'docker', bytes: 4.8e9, kind: 'guest' },
			{ name: 'home-assistant', bytes: 2.1e9, kind: 'guest' },
			{ name: 'adguard', bytes: 0.5e9, kind: 'guest' },
			{ name: 'hôte', bytes: 2.6e9, kind: 'host' },
			{ name: 'cache du noyau', bytes: 6.4e9, kind: 'cache' },
			{ name: 'libre', bytes: 8.7e9, kind: 'free' }
		],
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
		],
		disks: [
			{ name: 'nvme0n1', model: 'WD SN530 256 Go', health: 'ok', temp: 46, wear: 27 },
			{ name: 'sda', model: 'Intel 320 160 Go', health: 'ok', temp: null, wear: 13 },
			{ name: 'sdb', model: 'Seagate IronWolf 8 To', health: 'ok', temp: 34, wear: null }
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
			},
			{
				label: 'photos',
				value: '48 213',
				sub: 'immich · 2 391 vidéos · 612 Go',
				color: 'var(--sec)'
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
		],
		// Le conteneur en défaut de la carte Conteneurs, à sa place : la vue en étiquettes en fait son tiroir.
		incidents: [
			{
				root: { name: 'tdarr', kind: 'container', reason: 'redémarre en boucle' },
				path: [
					{ name: 'pve-01', kind: 'host' },
					{ name: 'docker', kind: 'guest' }
				],
				touched: []
			}
		]
	},
	// Démo : une seule machine, rien à choisir.
	traffic: {
		default: 'demo',
		machines: [
			{
				id: 'demo',
				name: 'NODE-01',
				kind: 'nœud',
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
			}
		],
		choices: [{ id: 'demo', name: 'NODE-01', kind: 'nœud', running: true, source: 'demo' }]
	},
	flow: DEMO_GRAPH,
	topology: DEMO_GRAPH,
	'plex-now': {
		source: 'tautulli',
		streams: [],
		idle: 'idle · 0 transcodage',
		upcoming: [
			{ source: 'radarr', title: 'Godzilla Minus Zero', when: '07 nov' },
			{ source: 'sonarr', title: 'Série S02E06', when: '09 nov' },
			{ source: 'sonarr', title: 'Autre série S01E03', when: '12 nov' }
		],
		recent: [
			{ title: 'Film du soir', user: 'alice', at: Math.floor(Date.now() / 1000) - 7200 },
			{ title: 'Série S01E04', user: 'bob', at: Math.floor(Date.now() / 1000) - 86400 },
			{ title: 'Documentaire', user: 'alice', at: Math.floor(Date.now() / 1000) - 180000 }
		]
	},
	// Un Eaton de 850 VA sur secteur, la batterie pleine ; la charge suit la journée.
	ups: {
		source: 'demo',
		ups: [
			mapUps(
				'eaton',
				{
					'device.mfr': 'EATON',
					'device.model': '5E 850i',
					'ups.status': 'OL',
					'ups.load': '18',
					'ups.realpower.nominal': '480',
					'battery.charge': '100',
					'battery.runtime': '1830',
					'input.voltage': '231.0',
					'output.voltage': '230.0'
				},
				{
					power: series(60, (i) => 80 + Math.round(20 * Math.sin(i / 7) + (i % 5 === 0 ? 14 : 0))),
					charge: series(60, () => 100)
				}
			)
		]
	},
	// Un après-midi d'averses, la pluie qui s'arrête le soir ; la semaine se refroidit.
	weather: {
		source: 'demo',
		place: 'Lyon',
		temp: 11,
		feels: 8,
		humidity: 82,
		wind: 18,
		night: false,
		kind: 'rain',
		label: 'averses',
		rainSoon: { inHours: 2, pct: 70 },
		hours: series(12, (i) => i).map((i) => ({
			at: Date.now() + i * 3_600_000,
			temp: [11, 11, 12, 12, 11, 10, 9, 9, 8, 8, 7, 7][i],
			rain: [20, 40, 70, 80, 50, 20, 0, 0, 0, 0, 0, 0][i],
			kind: i < 5 ? 'rain' : i < 8 ? 'cloudy' : 'clear'
		})),
		days: [
			{ min: 6, max: 13, rain: 60, kind: 'rain' },
			{ min: 5, max: 12, rain: 20, kind: 'cloudy' },
			{ min: 4, max: 15, rain: 0, kind: 'clear' },
			{ min: -2, max: 3, rain: 40, kind: 'snow' },
			{ min: 3, max: 9, rain: 70, kind: 'storm' }
		].map((day, i) => ({ ...day, at: Date.now() + (i + 1) * 86_400_000 }))
	},
	// Deux cibles : Internet (un DNS public) et la box, sur 24 h ; un pic en fin d'après-midi.
	home: {
		source: 'homeassistant',
		summary: {
			lights: { count: 3, names: ['Salon', 'Cuisine', 'Bureau'] },
			open: { count: 1, names: ['Fenêtre chambre'] },
			motion: { count: 0, names: [] },
			people: { count: 1, total: 2, names: ['Alex'] }
		},
		entities: Object.fromEntries(
			[
				['sensor.salon_temperature', 'Salon', 'sensor', null, 21.4, '°C', '', null],
				['sensor.consommation', 'Consommation', 'sensor', null, 412, 'W', '', null],
				[
					'binary_sensor.porte_entree',
					'Porte d’entrée',
					'binary_sensor',
					false,
					null,
					'',
					'fermée',
					null
				],
				['light.salon', 'Lumière salon', 'light', true, null, '', 'allumé', null],
				['climate.salon', 'Thermostat', 'climate', true, 20.5, '°', 'heat', 21],
				['person.alex', 'Alex', 'person', true, null, '', 'présent', null]
			].map(([id, name, domain, active, value, unit, text, target]) => [
				id,
				{ id, name, domain, active, value, unit, text, target }
			])
		)
	},
	// Une Freebox en fibre, un soir : la ligne bien occupée en réception.
	router: {
		source: 'freebox',
		state: 'up',
		media: 'ftth',
		down: 38_400_000,
		up: 2_100_000,
		maxDown: 1_000_000_000,
		maxUp: 87_500_000,
		history: {
			down: Array.from({ length: 60 }, (_, i) => Math.round(2e7 + 1.8e7 * Math.sin(i / 7) ** 2)),
			up: Array.from({ length: 60 }, (_, i) => Math.round(1.5e6 + 8e5 * Math.cos(i / 9) ** 2))
		},
		devices: {
			online: 14,
			known: 31,
			wifi: 9,
			names: ['Box TV', 'Console', 'NAS', 'PC bureau', 'Téléphone Alex', 'Téléphone Sam']
		},
		wifi: {
			enabled: true,
			bands: [
				{ name: '2,4 GHz', active: true },
				{ name: '5 GHz', active: true }
			]
		},
		box: { model: 'Freebox', uptime: 1_036_800, temp: 52, fan: 1800 }
	},
	speed: {
		hours: 24,
		speedtest: {
			last: {
				at: Date.now() - 3 * 3600_000,
				down: 942.3,
				up: 612.8,
				ping: 9.1,
				jitter: 0.8,
				server: 'Paris, France'
			},
			running: false,
			error: null,
			every: 24,
			// Un test par jour : entre deux, les tranches restent vides.
			down: Array.from({ length: 48 }, (_, i) => (i % 8 === 0 ? 900 + 40 * Math.sin(i) : null)),
			up: Array.from({ length: 48 }, (_, i) => (i % 8 === 0 ? 600 + 20 * Math.sin(i) : null))
		},
		targets: [
			{ name: 'INTERNET', host: '1.1.1.1:443', base: 12, spread: 3, peak: 38 },
			{ name: 'BOX', host: '192.168.1.1:80', base: 1.2, spread: 0.4, peak: 2.5 }
		].map(({ name, host, base, spread, peak }) => ({
			name,
			host,
			now: { ms: base, jitter: spread / 2, loss: 0, at: Date.now() },
			times: series(48, (i) => Math.floor(Date.now() / 1000) - (47 - i) * 1800),
			ms: series(48, (i) =>
				i === 34 ? peak : Math.round((base + spread * Math.sin(i / 4)) * 10) / 10
			),
			loss: series(48, (i) => (i === 34 ? 20 : 0)),
			since: Math.floor(Date.now() / 1000) - 86400
		}))
	},
	links: {
		source: 'demo',
		groups: [
			{
				group: 'Dev',
				items: [
					{ name: 'GitHub', href: 'https://github.com', abbr: 'GH' },
					{ name: 'Doc Svelte', href: 'https://svelte.dev/docs', abbr: 'SV' },
					{ name: 'Doc Proxmox', href: 'https://pve.proxmox.com/wiki', abbr: 'PX' }
				]
			},
			{
				group: 'Perso',
				items: [
					{ name: 'Open-Meteo', href: 'https://open-meteo.com' },
					{ name: 'Selfh.st', href: 'https://selfh.st' }
				]
			}
		]
	},
	api: {
		source: 'demo',
		values: {
			'data.repos': 42,
			'data.stars': 318,
			'data.open_issues': 7,
			'data.updated': 1795400000
		},
		lists: {
			'data.items': {
				total: 3,
				rows: [
					{ name: 'preemdesk', stars: 210, size: 52428800 },
					{ name: 'dotfiles', stars: 64, size: 1048576 },
					{ name: 'homelab-ansible', stars: 44, size: 3145728 }
				]
			}
		}
	},
	certificates: {
		total: 6,
		expired: 0,
		soon: 1,
		rows: [
			{
				host: 'photos.example.org',
				origin: 'https://photos.example.org',
				state: 'soon',
				days: 9,
				issuer: "Let's Encrypt"
			},
			{
				host: 'pve.lan:8006',
				origin: 'https://pve.lan:8006',
				state: 'untrusted',
				days: 640,
				issuer: 'Proxmox Virtual Environment',
				reason: 'non reconnu'
			},
			{
				host: 'cloud.example.org',
				origin: 'https://cloud.example.org',
				state: 'ok',
				days: 41,
				issuer: "Let's Encrypt"
			},
			{
				host: 'home.example.org',
				origin: 'https://home.example.org',
				state: 'ok',
				days: 68,
				issuer: "Let's Encrypt"
			},
			{
				host: 'media.example.org',
				origin: 'https://media.example.org',
				state: 'ok',
				days: 68,
				issuer: "Let's Encrypt"
			},
			{
				host: 'status.example.org',
				origin: 'https://status.example.org',
				state: 'ok',
				days: 84,
				issuer: 'ZeroSSL'
			}
		]
	},
	uptime: {
		source: 'demo',
		total: 7,
		up: 5,
		down: 1,
		rows: [
			{ name: 'Nextcloud', type: 'http', state: 'down', ms: null, certDays: 41 },
			{ name: 'Box Internet', type: 'ping', state: 'pending', ms: null, certDays: null },
			{ name: 'AdGuard', type: 'dns', state: 'up', ms: 12, certDays: null },
			{ name: 'Home Assistant', type: 'http', state: 'up', ms: 84, certDays: 68 },
			{ name: 'Jellyfin', type: 'http', state: 'up', ms: 140, certDays: 68 },
			{ name: 'Proxmox', type: 'http', state: 'up', ms: 61, certDays: null },
			{ name: 'Site perso', type: 'keyword', state: 'up', ms: 1240, certDays: 84 }
		]
	},
	remote: {
		source: 'demo',
		total: 6,
		online: 4,
		expiring: 1,
		peers: [
			{ name: 'pve-01', os: 'linux', ip: '100.64.0.1', online: true, seenMs: 0, expiresDays: null },
			{ name: 'nas-01', os: 'linux', ip: '100.64.0.2', online: true, seenMs: 0, expiresDays: 4 },
			{
				name: 'pixel-8',
				os: 'android',
				ip: '100.64.0.5',
				online: true,
				seenMs: 0,
				expiresDays: 120
			},
			{
				name: 'portable',
				os: 'windows',
				ip: '100.64.0.4',
				online: true,
				seenMs: 0,
				expiresDays: 150
			},
			{
				name: 'ipad',
				os: 'iOS',
				ip: '100.64.0.6',
				online: false,
				seenMs: 5 * 3600000,
				expiresDays: 90
			},
			{
				name: 'vps-backup',
				os: 'linux',
				ip: '100.64.0.9',
				online: false,
				seenMs: 3 * 86400000,
				expiresDays: null
			}
		]
	},
	indexers: {
		source: 'demo',
		total: 7,
		enabled: 6,
		failing: 1,
		rows: [
			{
				id: 4,
				name: 'TorrentLeech',
				state: 'failing',
				lasting: true,
				queries: 212,
				grabs: 3,
				ms: 2400,
				protocol: 'torrent',
				until: Date.now() + 40 * 60000
			},
			{
				id: 1,
				name: 'YggTorrent',
				state: 'ok',
				queries: 1840,
				grabs: 96,
				ms: 610,
				protocol: 'torrent'
			},
			{
				id: 2,
				name: 'NZBgeek',
				state: 'ok',
				queries: 1702,
				grabs: 41,
				ms: 380,
				protocol: 'usenet'
			},
			{ id: 3, name: 'Nyaa', state: 'ok', queries: 655, grabs: 22, ms: 290, protocol: 'torrent' },
			{
				id: 5,
				name: 'The Pirate Bay',
				state: 'ok',
				queries: 1840,
				grabs: 8,
				ms: 1200,
				protocol: 'torrent'
			},
			{
				id: 6,
				name: 'LimeTorrents',
				state: 'ok',
				queries: 1840,
				grabs: 2,
				ms: 950,
				protocol: 'torrent'
			},
			{
				id: 7,
				name: 'EZTV',
				state: 'off',
				queries: null,
				grabs: null,
				ms: null,
				protocol: 'torrent'
			}
		]
	},
	backups: {
		source: 'demo',
		total: 7,
		failed: 0,
		late: 1,
		maxDays: 8,
		task: { ageMs: 19 * 3600000, ok: true, status: 'OK' },
		store: { used: 412 * 1024 ** 3, total: 1800 * 1024 ** 3 },
		items: [
			{
				id: '108',
				kind: 'vm',
				name: 'win11',
				state: 'late',
				ageMs: 23 * 86400000,
				size: 38 * 1024 ** 3,
				count: 2
			},
			{
				id: '101',
				kind: 'ct',
				name: 'adguard',
				state: 'ok',
				ageMs: 19 * 3600000,
				size: 0.6 * 1024 ** 3,
				count: 4
			},
			{
				id: '102',
				kind: 'ct',
				name: 'docker',
				state: 'ok',
				ageMs: 19 * 3600000,
				size: 21 * 1024 ** 3,
				count: 4
			},
			{
				id: '103',
				kind: 'vm',
				name: 'homeassistant',
				state: 'ok',
				ageMs: 19 * 3600000,
				size: 7.4 * 1024 ** 3,
				count: 4
			},
			{
				id: '104',
				kind: 'ct',
				name: 'plex',
				state: 'ok',
				ageMs: 19 * 3600000,
				size: 3.1 * 1024 ** 3,
				count: 4
			},
			{
				id: '105',
				kind: 'ct',
				name: 'frigate',
				state: 'ok',
				ageMs: 19 * 3600000,
				size: 2.2 * 1024 ** 3,
				count: 4
			},
			{
				id: '106',
				kind: 'ct',
				name: 'caddy',
				state: 'ok',
				ageMs: 19 * 3600000,
				size: 0.3 * 1024 ** 3,
				count: 4
			},
			{ id: '109', kind: 'ct', name: 'sandbox', state: 'none', ageMs: null, size: null, count: 0 }
		]
	},
	containers: {
		source: 'demo',
		total: 14,
		running: 12,
		failing: 1,
		rows: [
			{
				name: 'tdarr',
				state: 'failing',
				reason: 'redémarre en boucle',
				status: 'redémarre',
				cpu: null,
				mem: null,
				limit: null
			},
			{
				name: 'plex',
				state: 'running',
				status: '6 j',
				cpu: 142.3,
				mem: 1.9 * 1024 ** 3,
				limit: 16 * 1024 ** 3
			},
			{
				name: 'immich-server',
				state: 'running',
				status: '6 j',
				cpu: 38.5,
				mem: 2.4 * 1024 ** 3,
				limit: 16 * 1024 ** 3
			},
			{
				name: 'qbittorrent',
				state: 'running',
				status: '2 j',
				cpu: 12.1,
				mem: 0.6 * 1024 ** 3,
				limit: 16 * 1024 ** 3
			},
			{
				name: 'frigate',
				state: 'running',
				status: '6 j',
				cpu: 9.8,
				mem: 1.1 * 1024 ** 3,
				limit: 16 * 1024 ** 3
			},
			{
				name: 'homeassistant',
				state: 'running',
				status: '3 j',
				cpu: 3.2,
				mem: 0.45 * 1024 ** 3,
				limit: 16 * 1024 ** 3
			},
			{
				name: 'sonarr',
				state: 'running',
				status: '6 j',
				cpu: 1.4,
				mem: 0.32 * 1024 ** 3,
				limit: 16 * 1024 ** 3
			},
			{
				name: 'radarr',
				state: 'running',
				status: '6 j',
				cpu: 1.1,
				mem: 0.29 * 1024 ** 3,
				limit: 16 * 1024 ** 3
			},
			{
				name: 'caddy',
				state: 'running',
				status: '6 j',
				cpu: 0.6,
				mem: 48 * 1024 ** 2,
				limit: 16 * 1024 ** 3
			},
			{
				name: 'adguardhome',
				state: 'running',
				status: '6 j',
				cpu: 0.4,
				mem: 96 * 1024 ** 2,
				limit: 16 * 1024 ** 3
			},
			{
				name: 'tautulli',
				state: 'running',
				status: '6 j',
				cpu: 0.3,
				mem: 140 * 1024 ** 2,
				limit: 16 * 1024 ** 3
			},
			{
				name: 'seerr',
				state: 'running',
				status: '6 j',
				cpu: 0.2,
				mem: 210 * 1024 ** 2,
				limit: 16 * 1024 ** 3
			},
			{
				name: 'gluetun',
				state: 'running',
				status: '2 j',
				cpu: 0.2,
				mem: 30 * 1024 ** 2,
				limit: 16 * 1024 ** 3
			},
			{ name: 'minecraft', state: 'stopped', status: 'arrêté', cpu: null, mem: null, limit: null }
		]
	},
	updates: {
		source: 'demo',
		watched: 24,
		updates: [
			{
				name: 'immich-server',
				image: 'ghcr.io/immich-app/immich-server',
				current: '1.140.0',
				latest: '2.0.1',
				kind: 'major'
			},
			{
				name: 'sonarr',
				image: 'lscr.io/linuxserver/sonarr',
				current: '4.0.14',
				latest: '4.0.15',
				kind: 'patch'
			},
			{ name: 'caddy', image: 'caddy', current: '2.9.1', latest: '2.10.0', kind: 'minor' },
			{
				name: 'adguardhome',
				image: 'adguard/adguardhome',
				current: 'latest',
				latest: 'image refaite',
				kind: 'digest'
			}
		]
	},
	requests: {
		source: 'demo',
		counts: { pending: 2, processing: 3, available: 92, total: 118 },
		items: [
			{
				id: '1',
				title: 'Film',
				year: '2026',
				kind: 'movie',
				user: 'ana',
				state: 'pending',
				at: 1795300000,
				href: null
			},
			{
				id: '2',
				title: 'Série',
				year: '2025',
				kind: 'tv',
				user: 'bob',
				state: 'pending',
				at: 1795200000,
				href: null
			},
			{
				id: '3',
				title: 'Documentaire',
				year: '2026',
				kind: 'movie',
				user: 'ana',
				state: 'processing',
				at: 1795100000,
				href: null
			},
			{
				id: '4',
				title: 'Série animée',
				year: '2024',
				kind: 'tv',
				user: 'cléo',
				state: 'partial',
				at: 1795000000,
				href: null
			},
			{
				id: '5',
				title: 'Film classique',
				year: '1982',
				kind: 'movie',
				user: 'bob',
				state: 'available',
				at: 1794900000,
				href: null
			},
			{
				id: '6',
				title: 'Film refusé',
				year: '2026',
				kind: 'movie',
				user: 'cléo',
				state: 'declined',
				at: 1794800000,
				href: null
			}
		]
	},
	downloads: {
		source: 'demo',
		down: 12400000,
		up: 830000,
		activeCount: 2,
		stalledCount: 2,
		stalledDays: 30,
		active: [
			{
				id: 'a',
				name: 'Distribution.Linux.Stable.amd64.iso',
				progress: 0.62,
				speed: 9800000,
				eta: 840
			},
			{ id: 'b', name: 'Documentaire.Espace.2160p', progress: 0.14, speed: 2600000, eta: null }
		],
		stalled: [
			{
				id: 'c',
				name: 'Archive.Rare.Sans.Sources',
				progress: 0.41,
				agoMs: 8100000000,
				old: true,
				broken: false
			},
			{
				id: 'd',
				name: 'Série.Ancienne.S01',
				progress: 0.88,
				agoMs: 259200000,
				old: false,
				broken: false
			}
		],
		done: [
			{ id: 'e', name: 'Film.Du.Week-end.1080p', size: 4200000000, agoMs: 5400000 },
			{ id: 'f', name: 'Album.Studio.FLAC', size: 620000000, agoMs: 86400000 }
		]
	},
	cameras: {
		cams: [{ name: 'CAM-01' }, { name: 'CAM-02' }]
	},
	terminal: {
		host: 'root@pve-01',
		lines: Array.from({ length: 60 }, (_, i) => ({
			...FEED[i % FEED.length],
			// Les dix dernières minutes, une ligne toutes les dix secondes.
			at: Date.now() - (60 - i) * 10000
		})),
		feed: FEED
	},
	alerts: {
		alerts: [
			{
				id: 'torrents',
				title: '9 téléchargements bloqués depuis 3 mois',
				meta: 'qbittorrent · stalledDL · Titre A, Titre B…',
				href: 'https://qbit.example.com'
			},
			{
				id: 'service:DroppedNeedle',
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
		})),
		today: dayKey(new Date()),
		entries: Array.from({ length: 70 }, (_, i) => i - 20).flatMap((offset) => {
			const day = dayKey(new Date(Date.now() + offset * 86400000));
			const ready = offset < 0;
			return offset % 3 === 0
				? [{ day, title: 'Série S02E06', kind: 'series', ready }]
				: offset % 5 === 0
					? [
							{ day, title: 'Film', kind: 'movie', ready },
							{ day, title: 'Animé S01E09', kind: 'anime', ready }
						]
					: offset % 11 === 0
						? [{ day, title: 'Artiste — Album', kind: 'album', ready }]
						: [];
		})
	},
	ticker: {
		items: [
			'caddy · cert *.example.com valide',
			'cloudflared · homelab-tunnel · 8 routes · healthy',
			'unraid NAS-01 · array started · 7.48 To libres',
			'minecraft bedrock · offline',
			'prowlarr · 400 grabs · 0 échec',
			'backups · dim. 05:00 → NAS + SSD'
		].map((title) => ({ source: 'HOMELAB', title, href: null }))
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
