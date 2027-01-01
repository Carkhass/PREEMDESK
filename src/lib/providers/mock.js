import { dayKey } from '#lib/format.js';
import { language } from '#lib/i18n/t.js';
import { buildGraph } from './graph.js';
import { lanScene } from './lan.js';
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

/** @type {Record<string, Record<string, unknown>>} */
const CACHE = {};

/**
 * Construit le jeu de démonstration dans la langue courante (`fr` ou `en`).
 * @param {string} lang
 * @returns {Record<string, unknown>}
 */
function buildDemo(lang) {
	const en = lang === 'en';
	/** @type {<T>(fr: T, english: T) => T} */
	const pick = (fr, english) => (en ? english : fr);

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
	 * @param {{ cpu?: number, mem?: number, limit?: number }} [usage]
	 */
	const service = (name, mono, meta, sub, group, state = 'up', usage) => ({
		name,
		mono,
		meta,
		group,
		state,
		href: sub.startsWith('/') || sub.includes('://') ? sub : `https://${sub}.example.com`,
		spark: spark(),
		...(usage
			? { usage: { cpu: usage.cpu ?? null, mem: usage.mem ?? null, limit: usage.limit ?? null } }
			: {})
	});

	const GB = pick('Go', 'GB');
	const MB = pick('Mo', 'MB');
	const TB = pick('To', 'TB');

	const GUESTS = [
		{
			id: '100',
			kind: 'VM',
			name: 'Home Assistant',
			ip: '.21',
			cores: 2,
			mem: `6 ${GB}`,
			cpu: 2,
			memPct: 80
		},
		{
			id: '101',
			kind: 'LXC',
			name: 'Plex',
			ip: '.22',
			cores: 4,
			mem: `2 ${GB}`,
			cpu: 7,
			memPct: 20
		},
		{
			id: '102',
			kind: 'LXC',
			name: 'Docker',
			ip: '.23',
			cores: 6,
			mem: `16 ${GB}`,
			cpu: 9,
			memPct: 45
		},
		{
			id: '103',
			kind: 'LXC',
			name: 'MQTT',
			ip: '.24',
			cores: 1,
			mem: `512 ${MB}`,
			cpu: 0,
			memPct: 4
		},
		{
			id: '104',
			kind: 'LXC',
			name: 'AdGuard',
			ip: '.25',
			cores: 1,
			mem: `512 ${MB}`,
			cpu: 4,
			memPct: 23
		},
		{
			id: '105',
			kind: 'LXC',
			name: 'Caddy',
			ip: '.26',
			cores: 1,
			mem: `512 ${MB}`,
			cpu: 1,
			memPct: 18
		}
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
		{
			kind: 'cmd',
			text: pick(
				'[qbittorrent] 9 torrents stalledDL > 90j',
				'[qbittorrent] 9 torrents stalledDL > 90d'
			)
		},
		{ kind: 'info', text: '[sonarr] 334 wanted · 232 queued' },
		{ kind: 'muted', text: '[unraid] array started · 14.5T used / 7.48T free' },
		{ kind: 'cmd', text: '# systemctl is-active caddy' },
		{ kind: 'ok', text: 'active' }
	];

	const DEMO_GRAPH = buildGraph(
		{
			nodes: [
				{ id: 'internet', kind: 'internet', name: 'INTERNET' },
				{ id: 'router', kind: 'router', name: pick('ROUTEUR', 'ROUTER'), ip: '192.168.1.1' },
				{
					id: 'home',
					kind: 'clients',
					name: pick('MAISON', 'HOME'),
					label: pick('12 appareils', '12 devices')
				},
				{ id: 'tunnel', kind: 'tunnel', name: 'CLOUDFLARE', label: '8 routes' },
				{ id: 'proxy', kind: 'proxy', name: 'CADDY', guest: '105' },
				{ id: 'dns', kind: 'dns', name: 'ADGUARD', guest: '104' },
				{ id: 'mqtt', kind: 'broker', name: 'MOSQUITTO', guest: '103' },
				{ id: 'nas', kind: 'nas', name: 'NAS-01', ip: '192.168.1.20', volume: 'nas' },
				{ id: 'vpn-torrents', kind: 'vpn', name: 'GLUETUN', label: 'qbittorrent, prowlarr +1' },
				{ id: 'vpn-soulseek', kind: 'vpn', name: 'GLUETUN-SLSKD', label: 'slskd' },
				{ id: 'cams', kind: 'device', name: pick('CAMÉRAS ×2', 'CAMERAS ×2') }
			],
			links: [
				{ from: 'internet', to: 'tunnel', kind: 'tunnel' },
				{ from: 'tunnel', to: '102', kind: 'tunnel', label: '8 routes' },
				{ from: 'home', to: 'dns', kind: 'dns', label: pick('résolution', 'lookup') },
				{ from: 'home', to: 'proxy', kind: 'https', metric: 'demo.home' },
				{ from: 'proxy', to: '102', kind: 'https', metric: 'demo.docker' },
				{ from: 'proxy', to: '100', kind: 'https', metric: 'demo.ha' },
				{ from: 'proxy', to: '101', kind: 'https', metric: 'demo.plex' },
				{ from: 'proxy', to: 'nas', kind: 'https' },
				{ from: 'host', to: 'nas', kind: 'storage', label: 'NFS' },
				{ from: 'host', to: 'nas', kind: 'backup', label: pick('dim. 05:00', 'Sun 05:00') },
				{
					from: 'dns',
					to: 'internet',
					kind: 'dns',
					label: pick('amont', 'upstream'),
					views: ['sortant']
				},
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
			].map(([id, kind, name, cpu, memPct]) => ({
				id,
				kind,
				name,
				cpu,
				memPct,
				status: 'running'
			})),
			addresses: {
				100: '192.168.1.21',
				101: '192.168.1.22',
				102: '192.168.1.23',
				103: '192.168.1.24',
				104: '192.168.1.25',
				105: '192.168.1.26'
			},
			volumes: [{ name: 'nas', pct: 66, value: pick('13,2 To / 20 To', '13.2 TB / 20 TB') }],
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

	const cores = [22, 4, 9, 31, 6, 12, 3, 18, 7, 41, 5, 2];
	return {
		node: {
			name: 'NODE-01',
			spec: `Proxmox VE · 6c/12t · 31 ${GB}`,
			uptime: pick('12j 06h', '12d 06h'),
			cpu: 13,
			ram: 63,
			ramDetail: '19.4/31 G',
			cores,
			// Les crêtes partent d'un relief, comme celles d'une vraie machine que le serveur a relevée.
			loadHistory: Array.from({ length: 36 }, (_, i) => ({
				at: i * 10000,
				loads: cores.map((load, k) =>
					Math.round(Math.min(100, Math.max(0, load + 14 * Math.sin(i * 0.7 + k * 1.9))))
				)
			})),
			ramParts: [
				{ name: 'media', bytes: 6.2e9, kind: 'guest' },
				{ name: 'docker', bytes: 4.8e9, kind: 'guest' },
				{ name: 'home-assistant', bytes: 2.1e9, kind: 'guest' },
				{ name: 'adguard', bytes: 0.5e9, kind: 'guest' },
				{ name: pick('hôte', 'host'), bytes: 2.6e9, kind: 'host' },
				{ name: pick('cache du noyau', 'kernel cache'), bytes: 6.4e9, kind: 'cache' },
				{ name: pick('libre', 'free'), bytes: 8.7e9, kind: 'free' }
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
			drives: [
				{ name: 'nvme0n1', pct: 64, warn: false },
				{ name: 'sda', pct: 41, warn: false }
			],
			net: '↓ 3 MB/s · ↑ 143 kB/s',
			pressure: 'load 0.07 · io 3.3%'
		},
		guests: { href: '/demo/proxmox', guests: GUESTS },
		storage: {
			note: pick('trim dim. 04:30', 'trim Sun 04:30'),
			volumes: [
				{
					name: 'local-lvm · NVMe',
					value: pick('58 % · usure 27 %', '58% · wear 27%'),
					pct: 58,
					color: 'var(--acc)'
				},
				{ name: 'NAS-01 · array', value: `14.5 / 22 ${TB}`, pct: 66, color: 'var(--sec)' },
				{ name: 'ssd-backup', value: `31 / 146 ${GB}`, pct: 21, color: 'var(--acc)' }
			],
			disks: [
				{ name: 'nvme0n1', model: `WD SN530 256 ${GB}`, health: 'ok', temp: 46, wear: 27 },
				{ name: 'sda', model: `Intel 320 160 ${GB}`, health: 'ok', temp: null, wear: 13 },
				{ name: 'sdb', model: `Seagate IronWolf 8 ${TB}`, health: 'ok', temp: 34, wear: null }
			]
		},
		counters: {
			items: [
				{
					key: 'movies',
					label: pick('films', 'movies'),
					value: '543',
					sub: 'radarr · 9 wanted',
					color: 'var(--acc)'
				},
				{
					key: 'series',
					label: pick('séries', 'series'),
					value: '118',
					sub: 'sonarr · 334 wanted',
					color: 'var(--acc)'
				},
				{ key: 'albums', label: 'albums', value: '586', sub: 'lidarr', color: 'var(--sec)' },
				{
					key: 'books',
					label: pick('livres audio', 'audiobooks'),
					value: '622',
					sub: 'audiobookshelf',
					color: 'var(--sec)'
				},
				{
					key: 'requests',
					label: pick('requêtes', 'requests'),
					value: '140',
					sub: pick('overseerr · 0 en attente', 'overseerr · 0 pending'),
					color: 'var(--color-bright)'
				},
				{
					key: 'photos',
					label: 'photos',
					value: pick('48 213', '48,213'),
					sub: pick('immich · 2 391 vidéos · 612 Go', 'immich · 2,391 videos · 612 GB'),
					color: 'var(--sec)'
				}
			]
		},
		services: {
			services: [
				service(
					'Plex',
					'PX',
					pick('0 stream · 543 films', '0 streams · 543 movies'),
					'plex',
					'medias',
					'up',
					{ cpu: 142.3, mem: 1.9 * 1024 ** 3, limit: 16 * 1024 ** 3 }
				),
				service('Tautulli', 'TT', 'idle', 'tautulli', 'medias', 'up', {
					cpu: 0.3,
					mem: 140 * 1024 ** 2,
					limit: 16 * 1024 ** 3
				}),
				service(
					'Overseerr',
					'OV',
					pick('0 attente · 160 ok', '0 pending · 160 ok'),
					'overseerr',
					'medias',
					'up',
					{ cpu: 0.2, mem: 210 * 1024 ** 2, limit: 16 * 1024 ** 3 }
				),
				service('Radarr', 'RD', '9 wanted · 399', 'radarr', 'medias', 'up', {
					cpu: 1.1,
					mem: 0.29 * 1024 ** 3,
					limit: 16 * 1024 ** 3
				}),
				service('Sonarr', 'SN', '334 wanted · 112', 'sonarr', 'medias', 'up', {
					cpu: 1.4,
					mem: 0.32 * 1024 ** 3,
					limit: 16 * 1024 ** 3
				}),
				service('Lidarr', 'LD', 'nightly', 'lidarr', 'medias', 'up', {
					cpu: 0.5,
					mem: 190 * 1024 ** 2,
					limit: 16 * 1024 ** 3
				}),
				service('Prowlarr', 'PW', '400 grabs', 'prowlarr', 'medias', 'up', {
					cpu: 0.4,
					mem: 120 * 1024 ** 2,
					limit: 16 * 1024 ** 3
				}),
				service(
					'qBittorrent',
					'QB',
					pick('9 bloqués · ↑714 kB/s', '9 stalled · ↑714 kB/s'),
					'qbit',
					'medias',
					'warn',
					{ cpu: 12.1, mem: 0.6 * 1024 ** 3, limit: 16 * 1024 ** 3 }
				),
				service(
					'DroppedNeedle',
					'DN',
					pick('config requise', 'setup required'),
					'musicseerr',
					'medias',
					'warn'
				),
				service('slskd', 'SK', 'via vpn', 'slskd', 'medias', 'up', {
					cpu: 0.8,
					mem: 95 * 1024 ** 2,
					limit: 16 * 1024 ** 3
				}),
				service(
					'Home Assistant',
					'HA',
					pick('1/6 lumières · 29/36', '1/6 lights · 29/36'),
					'ha',
					'maison',
					'up',
					{ cpu: 3.2, mem: 0.45 * 1024 ** 3, limit: 16 * 1024 ** 3 }
				),
				service('Frigate', 'FG', pick('2 caméras', '2 cameras'), 'frigate', 'maison', 'up', {
					cpu: 9.8,
					mem: 1.1 * 1024 ** 3,
					limit: 16 * 1024 ** 3
				}),
				service(
					'Unraid NAS-01',
					'UR',
					pick('cpu 1 % · 7.48 T libres', 'cpu 1% · 7.48 T free'),
					'unraid',
					'maison'
				),
				service('Minecraft BE', 'MC', 'offline', 'unraid', 'maison', 'off'),
				service('Proxmox', 'PV', 'pve-01', '/demo/proxmox', 'infra'),
				service('Portainer', 'PT', '29 running', '/demo/portainer', 'infra'),
				service('AdGuard', 'AG', pick('34 414 req', '34,414 req'), '/demo/adguard', 'infra', 'up', {
					cpu: 0.4,
					mem: 96 * 1024 ** 2,
					limit: 16 * 1024 ** 3
				}),
				service('Caddy', 'CD', '27 routes', 'caddy', 'infra', 'up', {
					cpu: 0.6,
					mem: 48 * 1024 ** 2,
					limit: 16 * 1024 ** 3
				}),
				service('Cloudflare', 'CF', 'healthy', 'https://one.dash.cloudflare.com', 'infra'),
				service('Audiobookshelf', 'AB', pick('622 livres', '622 books'), 'audiobook', 'outils'),
				service('Calibre', 'CW', 'ebooks', 'calibre', 'outils'),
				service('n8n', 'N8', 'workflows', 'n8n', 'outils'),
				service('MeTube', 'MT', 'yt-dlp', 'metube', 'outils'),
				service('Fitness', 'FT', 'pocketbase', 'fit', 'outils'),
				service('Homepage', 'HP', 'legacy', 'home', 'outils')
			],
			// Le conteneur en défaut de la carte Conteneurs, à sa place : la vue en étiquettes en fait son tiroir.
			incidents: [
				{
					root: {
						name: 'tdarr',
						kind: 'container',
						reason: pick('redémarre en boucle', 'restart loop')
					},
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
					kind: pick('nœud', 'node'),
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
			choices: [
				{ id: 'demo', name: 'NODE-01', kind: pick('nœud', 'node'), running: true, source: 'demo' }
			]
		},
		flow: DEMO_GRAPH,
		topology: {
			...DEMO_GRAPH,
			lineMbps: 2000,
			containers: [
				'sonarr radarr prowlarr overseerr bazarr qbittorrent gluetun gluetun-slskd slskd immich nextcloud paperless',
				'vaultwarden audiobookshelf grafana uptime-kuma miniflux n8n portainer cloudflared'
			]
				.join(' ')
				.split(' ')
				.map((name) => ({ name, state: 'up', ip: '192.168.1.23' }))
		},
		lan: demoLan(pick),
		'plex-now': {
			source: 'tautulli',
			streams: [],
			idle: pick('idle · 0 transcodage', 'idle · 0 transcodes'),
			upcoming: [
				{ source: 'radarr', title: 'Godzilla Minus Zero', when: pick('07 nov', 'Nov 07') },
				{
					source: 'sonarr',
					title: pick('Série S02E06', 'Show S02E06'),
					when: pick('09 nov', 'Nov 09')
				},
				{
					source: 'sonarr',
					title: pick('Autre série S01E03', 'Another Show S01E03'),
					when: pick('12 nov', 'Nov 12')
				}
			],
			recent: [
				{
					title: pick('Film du soir', 'Evening Movie'),
					user: 'alice',
					at: Math.floor(Date.now() / 1000) - 7200
				},
				{
					title: pick('Série S01E04', 'Show S01E04'),
					user: 'bob',
					at: Math.floor(Date.now() / 1000) - 86400
				},
				{
					title: pick('Documentaire', 'Documentary'),
					user: 'alice',
					at: Math.floor(Date.now() / 1000) - 180000
				}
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
						power: series(
							60,
							(i) => 80 + Math.round(20 * Math.sin(i / 7) + (i % 5 === 0 ? 14 : 0))
						),
						charge: series(60, () => 100)
					}
				)
			]
		},
		energy: {
			totalWatts: 412,
			hourlyCost: 0.104,
			currency: '€',
			tariff: {
				price: 0.2516,
				source: 'homeassistant',
				label: pick('Tempo Bleu HP', 'Tempo Blue Peak'),
				entity: 'sensor.tarif_edf_tempo',
				currency: '€'
			},
			tariffSettings: {
				currency: '€',
				pricePerKwh: 0.2516,
				offPeakPrice: 0.2068,
				offPeakHours: '22-6',
				tariffEntity: 'sensor.tarif_edf_tempo'
			},
			todayKwh: 5.14,
			todayCost: 1.29,
			monthKwh: 198.4,
			monthCost: 49.92,
			projectedMonthlyKwh: 296.6,
			projectedMonthlyCost: 74.63,
			sources: [
				{
					id: 'ups:eaton',
					name: 'Eaton 5E 850i (NUT)',
					kind: 'ups',
					watts: 195,
					estimated: true,
					share: 47,
					dailyCost: 1.18
				},
				{
					id: 'shelly:rack',
					name: pick('Baie 19" · Shelly', '19" Rack · Shelly'),
					kind: 'shelly',
					watts: 138,
					share: 33,
					dailyCost: 0.83
				},
				{
					id: 'node:node-exporter',
					name: 'NODE-01 (RAPL)',
					kind: 'node',
					watts: 47,
					share: 11,
					dailyCost: 0.28
				},
				{
					id: 'ha:sensor.switch_poe',
					name: 'Switch PoE (HA)',
					kind: 'home',
					watts: 32,
					share: 8,
					dailyCost: 0.19
				}
			],
			history: {
				rangeHours: 24,
				points: series(48, (i) => Math.round(375 + 48 * Math.sin(i / 6) + (i % 7 === 0 ? 34 : 0)))
			}
		},
		facts: {
			source: 'demo',
			lang: en ? 'en' : 'fr',
			items: [
				{
					kind: 'dyk',
					title: pick('Long métrage', 'Feature film'),
					href: pick(
						'https://fr.wikipedia.org/wiki/Long_m%C3%A9trage',
						'https://en.wikipedia.org/wiki/Feature_film'
					),
					text: pick(
						'En France, de 1964 à 2014, un film en 35 mm devenait un long métrage à partir de 58 minutes et 29 secondes.',
						'In France, from 1964 to 2014, a 35 mm film became a feature at 58 minutes and 29 seconds.'
					)
				},
				{
					kind: 'dyk',
					title: 'Black Tot Day',
					href: 'https://en.wikipedia.org/wiki/Black_Tot_Day',
					text: pick(
						'En 1970, des marins de la Royal Navy ont porté un brassard noir : leur ration quotidienne de rhum venait d’être supprimée.',
						'In 1970, Royal Navy sailors wore black armbands: their daily rum ration had just been abolished.'
					)
				},
				{
					kind: 'today',
					year: 1913,
					title: pick('Réserve fédérale', 'Federal Reserve'),
					href: 'https://en.wikipedia.org/wiki/Federal_Reserve',
					text: pick(
						'Les États-Unis se dotent d’une banque centrale : la Réserve fédérale.',
						'The United States gets a central bank: the Federal Reserve.'
					)
				},
				{
					kind: 'today',
					year: 1947,
					title: 'Transistor',
					href: 'https://en.wikipedia.org/wiki/Transistor',
					text: pick(
						'Aux Bell Labs, le premier transistor fait sa démonstration.',
						'At Bell Labs, the first transistor is demonstrated.'
					)
				},
				{
					kind: 'today',
					year: 1986,
					title: 'Rutan Voyager',
					href: 'https://en.wikipedia.org/wiki/Rutan_Voyager',
					text: pick(
						'L’avion Voyager boucle le premier tour du monde sans escale ni ravitaillement.',
						'The Voyager aircraft completes the first non-stop, unrefuelled flight around the world.'
					)
				}
			]
		},
		// Les fonds livrés tiennent lieu de galerie ; le deuxième porte un texte, comme l'image du jour de la NASA.
		gallery: {
			source: 'demo',
			from: 'folder',
			personal: false,
			images: [
				{
					id: 'a',
					src: '/wallpapers/cybercity-bokeh.webp',
					title: pick('mégapole', 'megacity'),
					meta: '2560 × 1429'
				},
				{
					id: 'b',
					src: '/wallpapers/city-bokeh.webp',
					title: pick('Ville floue', 'Blurred city'),
					meta: 'Preemdesk',
					date: '2026-12-23',
					text: pick(
						'Une image qui a un texte se range à gauche, son histoire à droite : c’est ainsi que s’affiche l’image astronomique du jour de la NASA.',
						'A picture with a text moves to the left, its story to the right: this is how NASA’s astronomy picture of the day is shown.'
					)
				},
				{ id: 'c', src: '/wallpapers/mesh.webp', title: pick('vague', 'wave'), meta: '2560 × 1440' }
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
			label: pick('averses', 'showers'),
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
				lights: {
					count: 3,
					names: pick(['Salon', 'Cuisine', 'Bureau'], ['Living room', 'Kitchen', 'Office'])
				},
				open: { count: 1, names: [pick('Fenêtre chambre', 'Bedroom window')] },
				motion: { count: 0, names: [] },
				people: { count: 1, total: 2, names: ['Alex'] }
			},
			entities: Object.fromEntries(
				[
					[
						'sensor.salon_temperature',
						pick('Salon', 'Living room'),
						'sensor',
						null,
						21.4,
						'°C',
						'',
						null
					],
					[
						'sensor.consommation',
						pick('Consommation', 'Power draw'),
						'sensor',
						null,
						412,
						'W',
						'',
						null
					],
					[
						'binary_sensor.porte_entree',
						pick('Porte d’entrée', 'Front door'),
						'binary_sensor',
						false,
						null,
						'',
						pick('fermée', 'closed'),
						null
					],
					[
						'light.salon',
						pick('Lumière salon', 'Living room light'),
						'light',
						true,
						null,
						'',
						pick('allumé', 'on'),
						null
					],
					['climate.salon', 'Thermostat', 'climate', true, 20.5, '°', 'heat', 21],
					['person.alex', 'Alex', 'person', true, null, '', pick('présent', 'home'), null]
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
			wanIp: '82.64.142.19',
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
				names: pick(
					['Box TV', 'Console', 'NAS', 'PC bureau', 'Téléphone Alex', 'Téléphone Sam'],
					['Apple TV', 'Console', 'NAS', 'Desktop PC', 'Alex Phone', 'Sam Phone']
				)
			},
			wifi: {
				enabled: true,
				bands: [
					{ name: pick('2,4 GHz', '2.4 GHz'), active: true },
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
				{ name: pick('BOX', 'ROUTER'), host: '192.168.1.1:80', base: 1.2, spread: 0.4, peak: 2.5 }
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
						{
							name: pick('Doc Svelte', 'Svelte Docs'),
							href: 'https://svelte.dev/docs',
							abbr: 'SV'
						},
						{
							name: pick('Doc Proxmox', 'Proxmox Wiki'),
							href: 'https://pve.proxmox.com/wiki',
							abbr: 'PX'
						}
					]
				},
				{
					group: pick('Perso', 'Personal'),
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
					reason: pick('non reconnu', 'untrusted')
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
			],
			domains: [
				{
					domain: 'homelab.example.org',
					state: 'ok',
					days: 214,
					registrar: 'OVHcloud',
					expiresAt: new Date(Date.now() + 214 * 86400000).toISOString()
				},
				{
					domain: 'media-vault.org',
					state: 'soon',
					days: 19,
					registrar: 'Cloudflare',
					expiresAt: new Date(Date.now() + 19 * 86400000).toISOString()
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
				{
					name: pick('Box Internet', 'WAN Router'),
					type: 'ping',
					state: 'pending',
					ms: null,
					certDays: null
				},
				{ name: 'AdGuard', type: 'dns', state: 'up', ms: 12, certDays: null },
				{ name: 'Home Assistant', type: 'http', state: 'up', ms: 84, certDays: 68 },
				{ name: 'Jellyfin', type: 'http', state: 'up', ms: 140, certDays: 68 },
				{ name: 'Proxmox', type: 'http', state: 'up', ms: 61, certDays: null },
				{
					name: pick('Site perso', 'Personal site'),
					type: 'keyword',
					state: 'up',
					ms: 1240,
					certDays: 84
				}
			]
		},
		remote: {
			source: 'demo',
			total: 6,
			online: 4,
			expiring: 1,
			peers: [
				{
					name: 'pve-01',
					os: 'linux',
					ip: '100.64.0.1',
					online: true,
					seenMs: 0,
					expiresDays: null
				},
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
					name: pick('portable', 'laptop'),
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
			total: 9,
			failed: 0,
			late: 1,
			maxDays: 8,
			task: { ageMs: 19 * 3600000, ok: true, status: 'OK' },
			store: { used: 412 * 1024 ** 3, total: 1800 * 1024 ** 3 },
			items: [
				{
					id: 'backrest:appdata-s3',
					kind: 'ext',
					group: 'external',
					engine: 'BACKREST',
					name: 'appdata → Backblaze B2',
					state: 'ok',
					ageMs: 4 * 3600000,
					size: 18.4 * 1024 ** 3,
					count: 1
				},
				{
					id: 'kopia:photos-nas',
					kind: 'ext',
					group: 'external',
					engine: 'KOPIA',
					name: 'nas:/volume1/photos',
					state: 'ok',
					ageMs: 11 * 3600000,
					size: 146 * 1024 ** 3,
					count: 1
				},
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
					reason: pick('redémarre en boucle', 'restart loop'),
					status: pick('redémarre', 'restarting'),
					cpu: null,
					mem: null,
					limit: null
				},
				{
					name: 'plex',
					state: 'running',
					status: pick('6 j', '6 d'),
					cpu: 142.3,
					mem: 1.9 * 1024 ** 3,
					limit: 16 * 1024 ** 3
				},
				{
					name: 'immich-server',
					state: 'running',
					status: pick('6 j', '6 d'),
					cpu: 38.5,
					mem: 2.4 * 1024 ** 3,
					limit: 16 * 1024 ** 3
				},
				{
					name: 'qbittorrent',
					state: 'running',
					status: pick('2 j', '2 d'),
					cpu: 12.1,
					mem: 0.6 * 1024 ** 3,
					limit: 16 * 1024 ** 3
				},
				{
					name: 'frigate',
					state: 'running',
					status: pick('6 j', '6 d'),
					cpu: 9.8,
					mem: 1.1 * 1024 ** 3,
					limit: 16 * 1024 ** 3
				},
				{
					name: 'homeassistant',
					state: 'running',
					status: pick('3 j', '3 d'),
					cpu: 3.2,
					mem: 0.45 * 1024 ** 3,
					limit: 16 * 1024 ** 3
				},
				{
					name: 'sonarr',
					state: 'running',
					status: pick('6 j', '6 d'),
					cpu: 1.4,
					mem: 0.32 * 1024 ** 3,
					limit: 16 * 1024 ** 3
				},
				{
					name: 'radarr',
					state: 'running',
					status: pick('6 j', '6 d'),
					cpu: 1.1,
					mem: 0.29 * 1024 ** 3,
					limit: 16 * 1024 ** 3
				},
				{
					name: 'caddy',
					state: 'running',
					status: pick('6 j', '6 d'),
					cpu: 0.6,
					mem: 48 * 1024 ** 2,
					limit: 16 * 1024 ** 3
				},
				{
					name: 'adguardhome',
					state: 'running',
					status: pick('6 j', '6 d'),
					cpu: 0.4,
					mem: 96 * 1024 ** 2,
					limit: 16 * 1024 ** 3
				},
				{
					name: 'tautulli',
					state: 'running',
					status: pick('6 j', '6 d'),
					cpu: 0.3,
					mem: 140 * 1024 ** 2,
					limit: 16 * 1024 ** 3
				},
				{
					name: 'seerr',
					state: 'running',
					status: pick('6 j', '6 d'),
					cpu: 0.2,
					mem: 210 * 1024 ** 2,
					limit: 16 * 1024 ** 3
				},
				{
					name: 'gluetun',
					state: 'running',
					status: pick('2 j', '2 d'),
					cpu: 0.2,
					mem: 30 * 1024 ** 2,
					limit: 16 * 1024 ** 3
				},
				{
					name: 'minecraft',
					state: 'stopped',
					status: pick('arrêté', 'stopped'),
					cpu: null,
					mem: null,
					limit: null
				}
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
					latest: pick('image refaite', 'rebuilt image'),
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
					title: pick('Film', 'Movie'),
					year: '2026',
					kind: 'movie',
					user: 'ana',
					state: 'pending',
					at: 1795300000,
					href: null
				},
				{
					id: '2',
					title: pick('Série', 'Series'),
					year: '2025',
					kind: 'tv',
					user: 'bob',
					state: 'pending',
					at: 1795200000,
					href: null
				},
				{
					id: '3',
					title: pick('Documentaire', 'Documentary'),
					year: '2026',
					kind: 'movie',
					user: 'ana',
					state: 'processing',
					at: 1795100000,
					href: null
				},
				{
					id: '4',
					title: pick('Série animée', 'Animated Series'),
					year: '2024',
					kind: 'tv',
					user: 'cléo',
					state: 'partial',
					at: 1795000000,
					href: null
				},
				{
					id: '5',
					title: pick('Film classique', 'Classic Movie'),
					year: '1982',
					kind: 'movie',
					user: 'bob',
					state: 'available',
					at: 1794900000,
					href: null
				},
				{
					id: '6',
					title: pick('Film refusé', 'Declined Movie'),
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
				{
					id: 'b',
					name: pick('Documentaire.Espace.2160p', 'Space.Documentary.2160p'),
					progress: 0.14,
					speed: 2600000,
					eta: null
				}
			],
			stalled: [
				{
					id: 'c',
					name: pick('Archive.Rare.Sans.Sources', 'Rare.Archive.No.Seeds'),
					progress: 0.41,
					agoMs: 8100000000,
					old: true,
					broken: false
				},
				{
					id: 'd',
					name: pick('Série.Ancienne.S01', 'Classic.Show.S01'),
					progress: 0.88,
					agoMs: 259200000,
					old: false,
					broken: false
				}
			],
			done: [
				{
					id: 'e',
					name: pick('Film.Du.Week-end.1080p', 'Weekend.Movie.1080p'),
					size: 4200000000,
					agoMs: 5400000
				},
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
					title: pick(
						'9 téléchargements bloqués depuis 3 mois',
						'9 downloads stalled for 3 months'
					),
					meta: pick(
						'qbittorrent · stalledDL · Titre A, Titre B…',
						'qbittorrent · stalledDL · Title A, Title B…'
					),
					href: 'https://qbit.example.com'
				},
				{
					id: 'service:DroppedNeedle',
					title: pick('DroppedNeedle attend sa configuration', 'DroppedNeedle requires setup'),
					meta: pick('slskd + bibliothèque + clé api', 'slskd + library + api key'),
					href: 'https://musicseerr.example.com'
				}
			]
		},
		network: {
			state: 'secure',
			checks: [
				{ name: pick('Tunnel Cloudflare', 'Cloudflare Tunnel'), meta: '8 routes' },
				{ name: 'Caddy · wildcard', meta: 'let’s encrypt' },
				{ name: 'AdGuard v4 + v6', meta: '.25' },
				{ name: pick('Pare-feu IPv6', 'IPv6 Firewall'), meta: pick('routeur', 'router') },
				{ name: 'VPN gluetun ×2', meta: 'wireguard' }
			],
			stats: [
				{ label: 'dns 24h', value: pick('34 414', '34,414'), color: 'var(--acc)' },
				{ label: pick('bloquées', 'blocked'), value: '14.4%', color: 'var(--color-pink)' },
				{ label: pick('latence', 'latency'), value: '49 ms', color: 'var(--sec)' }
			]
		},
		calendar: {
			month: 'nov',
			items: [
				{
					day: '03',
					title: 'Godzilla Minus Zero',
					source: pick('radarr · en salle', 'radarr · in theaters')
				},
				{ day: '05', title: pick('Série S02E06', 'Show S02E06'), source: 'sonarr' },
				{ day: '07', title: pick('Film', 'Movie'), source: 'radarr' },
				{ day: '10', title: pick('Série S01E09', 'Show S01E09'), source: 'sonarr' },
				{ day: '12', title: pick('Film', 'Movie'), source: 'radarr' }
			]
		},
		releases: {
			days: Array.from({ length: 14 }, (_, i) => ({
				key: String(i),
				weekday: pick(
					['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'],
					['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
				)[i % 7],
				day: i + 3,
				month: 'nov',
				today: i === 0,
				items:
					i % 3 === 0
						? [{ title: pick('Série S02E06', 'Show S02E06'), kind: 'series', ready: i === 0 }]
						: i % 5 === 0
							? [{ title: pick('Film', 'Movie'), kind: 'movie', ready: false }]
							: i % 4 === 0
								? [{ title: pick('Animé S01E09', 'Anime S01E09'), kind: 'anime', ready: false }]
								: []
			})),
			today: dayKey(new Date()),
			entries: Array.from({ length: 70 }, (_, i) => i - 20).flatMap((offset) => {
				const day = dayKey(new Date(Date.now() + offset * 86400000));
				const ready = offset < 0;
				return offset % 3 === 0
					? [{ day, title: pick('Série S02E06', 'Show S02E06'), kind: 'series', ready }]
					: offset % 5 === 0
						? [
								{ day, title: pick('Film', 'Movie'), kind: 'movie', ready },
								{ day, title: pick('Animé S01E09', 'Anime S01E09'), kind: 'anime', ready }
							]
						: offset % 11 === 0
							? [{ day, title: pick('Artiste — Album', 'Artist — Album'), kind: 'album', ready }]
							: [];
			})
		},
		ticker: {
			items: [
				pick('caddy · cert *.example.com valide', 'caddy · cert *.example.com valid'),
				'cloudflared · homelab-tunnel · 8 routes · healthy',
				pick(
					'unraid NAS-01 · array started · 7.48 To libres',
					'unraid NAS-01 · array started · 7.48 TB free'
				),
				'minecraft bedrock · offline',
				pick('prowlarr · 400 grabs · 0 échec', 'prowlarr · 400 grabs · 0 failed'),
				pick('backups · dim. 05:00 → NAS + SSD', 'backups · Sun 05:00 → NAS + SSD')
			].map((title) => ({ source: 'HOMELAB', title, href: null }))
		},
		switch: {
			source: 'demo',
			name: 'sw-rack',
			model: 'TP-Link Omada TL-SG2428P v4',
			version: '3',
			uptime: 4111200,
			poe: { usedW: 47.3, maxW: 250, ports: 7 },
			summary: {
				up: 16,
				total: 28,
				watchedDown: 1,
				errors: 1,
				rx: 174500000,
				tx: 50900000
			},
			ports: [
				{
					index: 1,
					name: 'Gi1/0/1',
					short: '1',
					sfp: false,
					alias: pick('Uplink Box Fibre', 'WAN Router Uplink'),
					state: 'up',
					speed: 1000,
					rx: 18500000,
					tx: 5250000,
					errDelta: 0,
					errTotal: 0,
					poe: false,
					poeFault: false,
					watched: true
				},
				{
					index: 2,
					name: 'Gi1/0/2',
					short: '2',
					sfp: false,
					alias: 'PVE-01 Proxmox',
					state: 'down',
					speed: 0,
					rx: 0,
					tx: 0,
					errDelta: 0,
					errTotal: 0,
					poe: false,
					poeFault: false,
					watched: true
				},
				{
					index: 3,
					name: 'Gi1/0/3',
					short: '3',
					sfp: false,
					alias: 'NAS Unraid',
					state: 'up',
					speed: 1000,
					rx: 39000000,
					tx: 10750000,
					errDelta: 0,
					errTotal: 0,
					poe: false,
					poeFault: false,
					watched: true
				},
				{
					index: 4,
					name: 'Gi1/0/4',
					short: '4',
					sfp: false,
					alias: pick('AP Salon Omada', 'Living Room AP'),
					state: 'up',
					speed: 1000,
					rx: 8000000,
					tx: 2375000,
					errDelta: 0,
					errTotal: 0,
					poe: true,
					poeFault: false,
					watched: true
				},
				{
					index: 5,
					name: 'Gi1/0/5',
					short: '5',
					sfp: false,
					alias: pick('AP Étage Omada', 'Upstairs AP'),
					state: 'up',
					speed: 1000,
					rx: 3500000,
					tx: 1125000,
					errDelta: 0,
					errTotal: 0,
					poe: true,
					poeFault: false,
					watched: true
				},
				{
					index: 6,
					name: 'Gi1/0/6',
					short: '6',
					sfp: false,
					alias: pick('Caméra Entrée', 'Front Door Cam'),
					state: 'up',
					speed: 100,
					rx: 775000,
					tx: 37500,
					errDelta: 0,
					errTotal: 0,
					poe: true,
					poeFault: false,
					watched: true
				},
				{
					index: 7,
					name: 'Gi1/0/7',
					short: '7',
					sfp: false,
					alias: pick('Caméra Jardin', 'Garden Cam'),
					state: 'up',
					speed: 100,
					rx: 1050000,
					tx: 50000,
					errDelta: 14,
					errTotal: 42,
					poe: true,
					poeFault: false,
					watched: true
				},
				{
					index: 8,
					name: 'Gi1/0/8',
					short: '8',
					sfp: false,
					alias: pick('Caméra Garage', 'Garage Cam'),
					state: 'up',
					speed: 100,
					rx: 637500,
					tx: 25000,
					errDelta: 0,
					errTotal: 0,
					poe: true,
					poeFault: false,
					watched: false
				},
				{
					index: 9,
					name: 'Gi1/0/9',
					short: '9',
					sfp: false,
					alias: pick('PC Bureau', 'Workstation'),
					state: 'up',
					speed: 1000,
					rx: 5500000,
					tx: 1500000,
					errDelta: 0,
					errTotal: 0,
					poe: false,
					poeFault: false,
					watched: false
				},
				{
					index: 10,
					name: 'Gi1/0/10',
					short: '10',
					sfp: false,
					alias: 'Apple TV',
					state: 'up',
					speed: 1000,
					rx: 2312500,
					tx: 100000,
					errDelta: 0,
					errTotal: 0,
					poe: false,
					poeFault: false,
					watched: false
				},
				{
					index: 11,
					name: 'Gi1/0/11',
					short: '11',
					sfp: false,
					alias: 'Zigbee PoE',
					state: 'up',
					speed: 100,
					rx: 50000,
					tx: 25000,
					errDelta: 0,
					errTotal: 0,
					poe: true,
					poeFault: false,
					watched: true
				},
				{
					index: 12,
					name: 'Gi1/0/12',
					short: '12',
					sfp: false,
					alias: pick('Imprimante', 'Printer'),
					state: 'up',
					speed: 100,
					rx: 12500,
					tx: 12500,
					errDelta: 0,
					errTotal: 0,
					poe: false,
					poeFault: false,
					watched: false
				},
				{
					index: 13,
					name: 'Gi1/0/13',
					short: '13',
					sfp: false,
					alias: '',
					state: 'down',
					speed: 0,
					rx: 0,
					tx: 0,
					errDelta: 0,
					errTotal: 0,
					poe: false,
					poeFault: false,
					watched: false
				},
				{
					index: 14,
					name: 'Gi1/0/14',
					short: '14',
					sfp: false,
					alias: '',
					state: 'down',
					speed: 0,
					rx: 0,
					tx: 0,
					errDelta: 0,
					errTotal: 0,
					poe: false,
					poeFault: false,
					watched: false
				},
				{
					index: 15,
					name: 'Gi1/0/15',
					short: '15',
					sfp: false,
					alias: 'Bench',
					state: 'admin_down',
					speed: 0,
					rx: 0,
					tx: 0,
					errDelta: 0,
					errTotal: 0,
					poe: false,
					poeFault: false,
					watched: false
				},
				{
					index: 16,
					name: 'Gi1/0/16',
					short: '16',
					sfp: false,
					alias: '',
					state: 'admin_down',
					speed: 0,
					rx: 0,
					tx: 0,
					errDelta: 0,
					errTotal: 0,
					poe: false,
					poeFault: false,
					watched: false
				},
				{
					index: 17,
					name: 'Gi1/0/17',
					short: '17',
					sfp: false,
					alias: '',
					state: 'down',
					speed: 0,
					rx: 0,
					tx: 0,
					errDelta: 0,
					errTotal: 0,
					poe: false,
					poeFault: false,
					watched: false
				},
				{
					index: 18,
					name: 'Gi1/0/18',
					short: '18',
					sfp: false,
					alias: '',
					state: 'down',
					speed: 0,
					rx: 0,
					tx: 0,
					errDelta: 0,
					errTotal: 0,
					poe: false,
					poeFault: false,
					watched: false
				},
				{
					index: 19,
					name: 'Gi1/0/19',
					short: '19',
					sfp: false,
					alias: 'PS5',
					state: 'up',
					speed: 1000,
					rx: 75000,
					tx: 25000,
					errDelta: 0,
					errTotal: 0,
					poe: false,
					poeFault: false,
					watched: false
				},
				{
					index: 20,
					name: 'Gi1/0/20',
					short: '20',
					sfp: false,
					alias: '',
					state: 'down',
					speed: 0,
					rx: 0,
					tx: 0,
					errDelta: 0,
					errTotal: 0,
					poe: false,
					poeFault: false,
					watched: false
				},
				{
					index: 21,
					name: 'Gi1/0/21',
					short: '21',
					sfp: false,
					alias: '',
					state: 'down',
					speed: 0,
					rx: 0,
					tx: 0,
					errDelta: 0,
					errTotal: 0,
					poe: false,
					poeFault: false,
					watched: false
				},
				{
					index: 22,
					name: 'Gi1/0/22',
					short: '22',
					sfp: false,
					alias: 'Pi DNS',
					state: 'up',
					speed: 1000,
					rx: 225000,
					tx: 175000,
					errDelta: 0,
					errTotal: 0,
					poe: true,
					poeFault: false,
					watched: true
				},
				{
					index: 23,
					name: 'Gi1/0/23',
					short: '23',
					sfp: false,
					alias: '',
					state: 'down',
					speed: 0,
					rx: 0,
					tx: 0,
					errDelta: 0,
					errTotal: 0,
					poe: false,
					poeFault: false,
					watched: false
				},
				{
					index: 24,
					name: 'Gi1/0/24',
					short: '24',
					sfp: false,
					alias: '',
					state: 'down',
					speed: 0,
					rx: 0,
					tx: 0,
					errDelta: 0,
					errTotal: 0,
					poe: false,
					poeFault: false,
					watched: false
				},
				{
					index: 25,
					name: 'Te1/0/25',
					short: 'T25',
					sfp: true,
					alias: 'Trunk PVE-Lab',
					state: 'up',
					speed: 1000,
					rx: 23125000,
					tx: 11500000,
					errDelta: 0,
					errTotal: 0,
					poe: false,
					poeFault: false,
					watched: true
				},
				{
					index: 26,
					name: 'Te1/0/26',
					short: 'T26',
					sfp: true,
					alias: 'DAC NAS 10G',
					state: 'up',
					speed: 10000,
					rx: 77500000,
					tx: 17500000,
					errDelta: 0,
					errTotal: 0,
					poe: false,
					poeFault: false,
					watched: true
				},
				{
					index: 27,
					name: 'Te1/0/27',
					short: 'T27',
					sfp: true,
					alias: '',
					state: 'down',
					speed: 0,
					rx: 0,
					tx: 0,
					errDelta: 0,
					errTotal: 0,
					poe: false,
					poeFault: false,
					watched: false
				},
				{
					index: 28,
					name: 'Te1/0/28',
					short: 'T28',
					sfp: true,
					alias: '',
					state: 'down',
					speed: 0,
					rx: 0,
					tx: 0,
					errDelta: 0,
					errTotal: 0,
					poe: false,
					poeFault: false,
					watched: false
				}
			],
			metrics: {
				'snmp.up': '16/28',
				'snmp.rate': '1.80 Gb/s',
				'snmp.poe': '47/250 W'
			}
		},
		git: buildDemoGit(pick)
	};
}

/**
 * Un réseau de maison fictif : une box à quatre ports, un switch SNMP au bureau, un répéteur Wi-Fi.
 * @param {<T>(fr: T, english: T) => T} pick
 */
function demoLan(pick) {
	const mac = (/** @type {number} */ n) => `02:00:00:00:00:${n.toString(16).padStart(2, '0')}`;
	/** @type {[number, string, string, 'wired' | 'wifi', string, number | null, boolean, number][]} */
	const rows = [
		[1, pick('Lecteur salon', 'Living room player'), 'tv', 'wired', 'box', null, true, 0],
		[2, pick('Télé salon', 'Living room TV'), 'tv', 'wired', 'box', null, true, 0],
		[3, 'Console', 'console', 'wired', 'box', null, true, 0],
		[4, 'pve', 'server', 'wired', 'box', null, true, 0],
		[5, pick('PC jeux', 'Gaming PC'), 'computer', 'wired', 'box', null, true, 0],
		[6, pick('PC bureau', 'Desktop PC'), 'computer', 'wired', 'box', null, true, 0],
		[7, pick('Imprimante', 'Printer'), 'home', 'wired', 'box', null, true, 0],
		[8, pick('Caméra garage', 'Garage camera'), 'home', 'wired', 'box', null, true, 0],
		[9, 'nas', 'server', 'wired', 'box', null, true, 0],
		[10, pick('Hub domotique', 'Smart home hub'), 'home', 'wired', 'box', null, true, 0],
		[11, pick('Prise connectée', 'Smart plug'), 'home', 'wired', 'box', null, true, 0],
		[12, pick('Vieux portable', 'Old laptop'), 'computer', 'wired', 'box', null, false, 0],
		[20, pick('Téléphone Alex', 'Alex phone'), 'phone', 'wifi', 'box', -48, true, 2_400_000],
		[21, pick('Téléphone Sam', 'Sam phone'), 'phone', 'wifi', 'box', -61, true, 120_000],
		[22, pick('Tablette', 'Tablet'), 'phone', 'wifi', 'box', -66, true, 4_000],
		[23, pick('Portable Alex', 'Alex laptop'), 'computer', 'wired', 'box', null, true, 0],
		[24, pick('Enceinte cuisine', 'Kitchen speaker'), 'home', 'wifi', 'box', -70, true, 1_000],
		[25, pick('Ampoule salon', 'Living room bulb'), 'home', 'wifi', 'box', -74, true, 200],
		[26, pick('Thermostat', 'Thermostat'), 'home', 'wifi', 'box', -58, true, 300],
		[27, pick('Montre', 'Watch'), 'phone', 'wifi', 'box', null, false, 0],
		[28, pick('Répéteur', 'Repeater'), 'network', 'wifi', 'box', -52, true, 600_000],
		[30, pick('Télé chambre', 'Bedroom TV'), 'tv', 'wifi', 'repeater:demo', -57, true, 900_000],
		[
			31,
			pick('Portable invité', 'Guest laptop'),
			'computer',
			'wifi',
			'repeater:demo',
			-69,
			true,
			30_000
		],
		[
			32,
			pick('Caméra jardin', 'Garden camera'),
			'home',
			'wifi',
			'repeater:demo',
			-78,
			true,
			150_000
		],
		[40, 'sw-bureau', 'network', 'wired', 'box', null, true, 0],
		// Branché ailleurs que sur un port lu : la scène le range sous « port inconnu ».
		[13, pick('Routeur de test', 'Test router'), 'other', 'wired', 'box', null, true, 0],
		// Des appareils vus un jour, débranchés depuis : une box en garde des dizaines.
		...Array.from(
			{ length: 24 },
			(_, i) =>
				/** @type {[number, string, string, 'wired' | 'wifi', string, number | null, boolean, number]} */ ([
					60 + i,
					`${pick('Ancien appareil', 'Old device')} ${i + 1}`,
					['computer', 'phone', 'other', 'tv'][i % 4],
					i % 3 ? 'wifi' : 'wired',
					'box',
					null,
					false,
					0
				])
		)
	];
	const devices = rows.map(([n, name, kind, link, ap, signal, online, rate]) => ({
		mac: mac(n),
		name,
		ip: `192.0.2.${n}`,
		kind: /** @type {any} */ (kind),
		link,
		ap,
		signal,
		online,
		down: link === 'wifi' && online ? rate : null,
		up: link === 'wifi' && online ? Math.round(rate / 12) : null
	}));
	const port = (
		/** @type {number} */ id,
		/** @type {number[]} */ macs,
		/** @type {number} */ speed,
		/** @type {number} */ down
	) => ({
		id,
		label: `LAN ${id}`,
		sfp: false,
		linked: true,
		speed,
		macs: macs.map(mac),
		down,
		up: Math.round(down / 10)
	});
	const swPort = (
		/** @type {number} */ index,
		/** @type {string} */ short,
		/** @type {number} */ speed,
		/** @type {number} */ tx,
		extra = {}
	) => ({
		index,
		short,
		state: speed ? 'up' : 'down',
		speed,
		rx: Math.round(tx / 8),
		tx,
		...extra
	});
	return {
		source: 'freebox',
		...lanScene(
			{
				devices,
				internet: { state: 'up', down: 38_400_000 / 8, up: 2_100_000 / 8 },
				wifi: true,
				boxPorts: [
					port(1, [1], 1000, 2_600_000),
					port(2, [2], 1000, 40_000),
					port(3, [3], 1000, 0),
					port(4, [10, 11], 100, 2_000),
					{
						id: 9999,
						label: 'SFP+',
						sfp: true,
						linked: true,
						speed: 10000,
						macs: [4, 5, 6, 7, 8, 9, 40, 23].map(mac),
						down: 9_000_000,
						up: 3_000_000
					}
				],
				switches: [
					{
						id: 's0',
						name: 'sw-bureau',
						model: 'SG2008P',
						ip: '192.0.2.40',
						ports: [
							swPort(1, '1', 2500, 1_800_000),
							swPort(2, '2', 1000, 6_500_000),
							swPort(3, '3', 1000, 25_000),
							swPort(4, '4', 100, 0),
							swPort(5, '5', 100, 180_000, { poe: true }),
							swPort(6, '6', 0, 0),
							swPort(7, 'S1', 10000, 9_000_000, { sfp: true }),
							swPort(8, 'S2', 10000, 3_400_000, { sfp: true })
						],
						macs: {
							1: [mac(4)],
							2: [mac(5), mac(23)],
							3: [mac(6)],
							4: [mac(7)],
							5: [mac(8)],
							7: [mac(99), mac(20), mac(21)],
							8: [mac(9)]
						}
					}
				]
			},
			(m) => `demo-${m.slice(-2)}`
		),
		ai: {
			source: 'demo',
			ready: true,
			message: '',
			level: 'facts',
			budget: 100_000,
			used: 18_420,
			week: 142_000,
			month: 618_000,
			year: 2_840_000,
			model: 'gemini-2.5-flash',
			format: 'openai',
			local: {
				runningCount: 2,
				installedCount: 7,
				usedVramBytes: 17.6 * 1024 ** 3,
				totalVramBytes: 24 * 1024 ** 3,
				running: [
					{
						name: 'qwen2.5-coder:14b-instruct-q5_K_M',
						source: 'ollama',
						vramBytes: 11.4 * 1024 ** 3,
						params: '14B',
						quant: 'Q5_K_M',
						contextLength: 32768
					},
					{
						name: 'nomic-embed-text:latest',
						source: 'ollama',
						vramBytes: 6.2 * 1024 ** 3,
						params: '137M',
						quant: 'F16',
						contextLength: 8192
					}
				]
			}
		},
		printer3d: {
			source: 'bambu-x1c + voron-v0',
			printing: 1,
			errors: 0,
			printers: [
				{
					id: 'bambu-x1c',
					name: 'Bambu Lab X1C',
					engine: 'BAMBU',
					state: 'printing',
					online: true,
					file: 'gridfinity_rack_tray_v3',
					progress: 68,
					layer: 142,
					totalLayers: 210,
					remainingMin: 34,
					nozzle: 220,
					nozzleTarget: 220,
					bed: 60,
					bedTarget: 60,
					chamber: 38,
					fanPct: 70,
					filaments: [
						{ slot: '1-1', material: 'PLA+', color: '#fcee0a' },
						{ slot: '1-2', material: 'PETG', color: '#3ad6e0' },
						{ slot: '1-3', material: 'ABS', color: '#1a1a1a' },
						{ slot: '1-4', material: 'TPU', color: '#ff3b30' }
					],
					error: '',
					hasSnapshot: false,
					href: null
				},
				{
					id: 'voron-v0',
					name: 'Voron V0.2',
					engine: 'KLIPPER',
					state: 'idle',
					online: true,
					file: '',
					progress: 0,
					layer: null,
					totalLayers: null,
					remainingMin: null,
					nozzle: 28,
					nozzleTarget: 0,
					bed: 26,
					bedTarget: 0,
					chamber: null,
					fanPct: 0,
					filaments: [],
					error: '',
					hasSnapshot: false,
					href: null
				}
			]
		},
		kvm: {
			source: 'pikvm-nas',
			online: 1,
			total: 1,
			kvms: [
				{
					id: 'pikvm-nas',
					name: 'PiKVM NAS-01',
					engine: 'PIKVM',
					online: true,
					atxPower: true,
					atxHdd: true,
					hdmiReady: true,
					resolution: '1920×1080 @60Hz',
					clients: 0,
					msdConnected: true,
					msdImage: 'proxmox-ve_8.3-1.iso',
					hasSnapshot: false,
					canControl: false,
					href: null
				}
			]
		},
		sync: {
			source: 'syncthing + minio-s3',
			syncingCount: 1,
			errorCount: 0,
			syncthing: [
				{
					kind: 'syncthing',
					source: 'syncthing',
					onlinePeers: 3,
					totalPeers: 4
				}
			],
			folders: [
				{
					id: 'obsidian-vault',
					source: 'syncthing',
					name: 'Obsidian Vault',
					state: 'idle',
					pct: 100,
					globalBytes: 420 * 1024 ** 2,
					errors: 0
				},
				{
					id: 'camera-raws',
					source: 'syncthing',
					name: 'Photos RAW',
					state: 'syncing',
					pct: 74,
					globalBytes: 84 * 1024 ** 3,
					errors: 0
				}
			],
			s3: [
				{
					kind: 's3',
					engine: 'MINIO',
					source: 'minio-s3',
					online: true,
					usedBytes: 620 * 1024 ** 3,
					totalBytes: 2000 * 1024 ** 3,
					drivesOnline: 4,
					drivesOffline: 0,
					bucketsCount: 5,
					buckets: [
						{ name: 'restic-backups', bytes: 380 * 1024 ** 3, objects: 92410 },
						{ name: 'immich-archive', bytes: 190 * 1024 ** 3, objects: 41200 },
						{ name: 'loki-logs', bytes: 50 * 1024 ** 3, objects: 18500 }
					]
				}
			]
		},
		automations: {
			source: 'gitlab + n8n',
			hasCi: true,
			hasN8n: true,
			runnersOnline: 2,
			runnersTotal: 2,
			failures24h: 1,
			runningCount: 1,
			total: 4,
			runs: [
				{
					id: '1',
					kind: 'ci',
					engine: 'GITLAB',
					name: 'homelab/infra-ansible',
					ref: 'main',
					status: 'running',
					ageMs: 90_000,
					durationSec: null,
					href: null
				},
				{
					id: '2',
					kind: 'n8n',
					engine: 'N8N',
					name: 'Backup Alert → Discord',
					ref: 'actif',
					status: 'failed',
					ageMs: 3200_000,
					durationSec: null,
					href: null
				},
				{
					id: '3',
					kind: 'ci',
					engine: 'GITLAB',
					name: 'homelab/caddy-routes',
					ref: 'main',
					status: 'ok',
					ageMs: 5 * 3600_000,
					durationSec: 47,
					href: null
				},
				{
					id: '4',
					kind: 'n8n',
					engine: 'N8N',
					name: 'Daily Digest → Telegram',
					ref: 'actif',
					status: 'ok',
					ageMs: 9 * 3600_000,
					durationSec: null,
					href: null
				}
			]
		}
	};
}

/**
 * Données factices de la carte Git : noms inventés de la maquette validée, activité 26 semaines,
 * trafic 14 jours (dont un dépôt sans droit « Administration : read »).
 * @param {<T>(fr: T, en: T) => T} pick
 */
function buildDemoGit(pick) {
	const now = Date.now();
	const min = 60_000;
	const hr = 3_600_000;
	const day = 86_400_000;

	/** @param {number[]} pattern */
	const makeActivity = (pattern) => {
		const weeks26 = Array.from({ length: 182 }, (_, i) => {
			const w = Math.floor(i / 7);
			const d = i % 7;
			const base = pattern[(w * 5 + d * 3) % pattern.length];
			return d >= 5 && base > 2 ? Math.floor(base / 2) : base;
		});
		const total26 = weeks26.reduce((s, n) => s + n, 0);
		const total12 = weeks26.slice(-84).reduce((s, n) => s + n, 0);
		return { status: 'ok', weeks26, total12, total26 };
	};

	/** @param {number[]} views @param {number[]} clones @param {{ name: string, count: number, uniques: number }[]} referrers @param {{ path: string, count: number, uniques: number }[]} paths */
	const makeTraffic = (views, clones, referrers, paths) => {
		const days = views.map((v, i) => {
			const date = dayKey(new Date(now - (views.length - 1 - i) * day));
			const c = clones[i] ?? 0;
			return {
				date,
				views: v,
				viewsUniques: Math.max(1, Math.round(v * 0.31)),
				clones: c,
				clonesUniques: Math.max(1, Math.round(c * 0.48))
			};
		});
		return {
			status: 'ok',
			viewsTotal: days.reduce((s, d) => s + d.views, 0),
			viewsUniques: days.reduce((s, d) => s + d.viewsUniques, 0),
			clonesTotal: days.reduce((s, d) => s + d.clones, 0),
			clonesUniques: days.reduce((s, d) => s + d.clonesUniques, 0),
			days,
			referrers,
			paths
		};
	};

	const repos = [
		{
			id: 'nova/holo-relay',
			owner: 'nova',
			name: 'holo-relay',
			href: 'https://github.com/nova/holo-relay',
			branch: 'main',
			isPublic: true,
			error: null,
			stars: 418,
			openIssues: 14,
			release: {
				tag: 'v2.4.1',
				publishedAt: now - 9 * day,
				href: 'https://github.com/nova/holo-relay/releases/tag/v2.4.1'
			},
			mainCi: 'fail',
			quiet: false,
			reviewCount: 1,
			conflictCount: 1,
			prCount: 3,
			runs: [
				{
					id: '9101',
					name: 'CI // Build & Tests',
					title: pick(
						'fix(relay): corriger le dépassement de tampon sur trame tronquée',
						'fix(relay): fix buffer overrun on truncated frame'
					),
					branch: 'main',
					isMain: true,
					status: 'fail',
					durationSec: 222,
					at: now - 14 * min,
					sha: '8f3c2a1',
					href: 'https://github.com/nova/holo-relay/actions/runs/9101'
				},
				{
					id: '9102',
					name: 'CI // Build & Tests',
					title: pick(
						'Pool de connexions WebSocket persistant',
						'Persistent WebSocket connection pool'
					),
					branch: 'feat/ws-pool',
					isMain: false,
					status: 'ok',
					durationSec: 175,
					at: now - 48 * min,
					sha: '4d91e0b',
					href: 'https://github.com/nova/holo-relay/actions/runs/9102'
				},
				{
					id: '9103',
					name: 'Lint & Audit',
					title: pick(
						'Chiffrement ChaCha20 pour les flux UDP',
						'ChaCha20 encryption for UDP streams'
					),
					branch: 'feat/chacha20',
					isMain: false,
					status: 'fail',
					durationSec: 68,
					at: now - 2 * hr,
					sha: '9b20d11',
					href: 'https://github.com/nova/holo-relay/actions/runs/9103'
				},
				{
					id: '9104',
					name: 'Release Docker',
					title: pick('chore(release): v2.4.1', 'chore(release): v2.4.1'),
					branch: 'main',
					isMain: true,
					status: 'ok',
					durationSec: 312,
					at: now - 1 * day,
					sha: '3a7e410',
					href: 'https://github.com/nova/holo-relay/actions/runs/9104'
				}
			],
			prs: [
				{
					number: 139,
					title: pick(
						'Chiffrement ChaCha20 pour les flux UDP',
						'ChaCha20 encryption for UDP streams'
					),
					author: 'm.sora',
					at: now - 1 * day,
					conflict: true,
					checks: 'fail',
					reviewRequested: false,
					draft: false,
					href: 'https://github.com/nova/holo-relay/pull/139'
				},
				{
					number: 142,
					title: pick(
						'Pool de connexions WebSocket persistant',
						'Persistent WebSocket connection pool'
					),
					author: 'k.valen',
					at: now - 4 * hr,
					conflict: false,
					checks: 'ok',
					reviewRequested: true,
					draft: false,
					href: 'https://github.com/nova/holo-relay/pull/142'
				},
				{
					number: 136,
					title: pick(
						'Exporter les métriques en OpenTelemetry',
						'Export metrics via OpenTelemetry'
					),
					author: 'r.chen',
					at: now - 3 * day,
					conflict: false,
					checks: 'none',
					reviewRequested: false,
					draft: true,
					href: 'https://github.com/nova/holo-relay/pull/136'
				}
			],
			commits: [
				{
					sha: '8f3c2a1',
					message: pick(
						'fix(relay): corriger le dépassement de tampon sur trame tronquée',
						'fix(relay): fix buffer overrun on truncated frame'
					),
					author: 'k.valen',
					at: now - 14 * min,
					ci: 'fail',
					href: 'https://github.com/nova/holo-relay/commit/8f3c2a1'
				},
				{
					sha: '3a7e410',
					message: pick(
						'perf(ring): préallouer les blocs de 64 Ko au démarrage',
						'perf(ring): preallocate 64 KB blocks at startup'
					),
					author: 'm.sora',
					at: now - 1 * day,
					ci: 'ok',
					href: 'https://github.com/nova/holo-relay/commit/3a7e410'
				},
				{
					sha: '7c21f9e',
					message: pick(
						'docs(install): exemple systemd avec redémarrage doux',
						'docs(install): systemd unit example with graceful reload'
					),
					author: 'r.chen',
					at: now - 2 * day,
					ci: 'ok',
					href: 'https://github.com/nova/holo-relay/commit/7c21f9e'
				},
				{
					sha: '1d08b55',
					message: pick('chore(deps): monter libtls en 1.8.4', 'chore(deps): bump libtls to 1.8.4'),
					author: 'k.valen',
					at: now - 4 * day,
					ci: 'ok',
					href: 'https://github.com/nova/holo-relay/commit/1d08b55'
				}
			],
			activity: makeActivity([0, 2, 4, 1, 6, 3, 0, 1, 5, 8, 2, 0, 3, 4, 1]),
			traffic: makeTraffic(
				[92, 114, 108, 126, 148, 134, 118, 156, 214, 248, 196, 172, 164, 178],
				[6, 9, 8, 11, 14, 12, 9, 13, 18, 22, 15, 11, 10, 12],
				[
					{ name: 'github.com', count: 842, uniques: 312 },
					{ name: 'news.ycombinator.com', count: 618, uniques: 244 },
					{ name: 'reddit.com', count: 294, uniques: 121 },
					{ name: 'lobste.rs', count: 146, uniques: 68 }
				],
				[
					{ path: '/nova/holo-relay', count: 1240, uniques: 468 },
					{ path: '/nova/holo-relay/releases', count: 412, uniques: 185 },
					{ path: '/nova/holo-relay/blob/main/README.md', count: 268, uniques: 142 },
					{ path: '/nova/holo-relay/issues', count: 138, uniques: 64 }
				]
			)
		},
		{
			id: 'nova/pulse-agent',
			owner: 'nova',
			name: 'pulse-agent',
			href: 'https://github.com/nova/pulse-agent',
			branch: 'main',
			isPublic: true,
			error: null,
			stars: 184,
			openIssues: 6,
			release: {
				tag: 'v1.9.0',
				publishedAt: now - 16 * day,
				href: 'https://github.com/nova/pulse-agent/releases/tag/v1.9.0'
			},
			mainCi: 'ok',
			quiet: false,
			reviewCount: 1,
			conflictCount: 0,
			prCount: 1,
			runs: [
				{
					id: '8201',
					name: 'CI // Go Test',
					branch: 'main',
					isMain: true,
					status: 'ok',
					durationSec: 84,
					at: now - 3 * hr,
					sha: '5e12b8c',
					href: 'https://github.com/nova/pulse-agent/actions/runs/8201'
				},
				{
					id: '8202',
					name: 'CI // Go Test',
					branch: 'feat/nvme-smart',
					isMain: false,
					status: 'ok',
					durationSec: 91,
					at: now - 5 * hr,
					sha: 'a904f22',
					href: 'https://github.com/nova/pulse-agent/actions/runs/8202'
				}
			],
			prs: [
				{
					number: 44,
					title: pick('Lecture SMART NVMe sans privilège root', 'Rootless NVMe SMART readout'),
					author: 'm.sora',
					at: now - 5 * hr,
					conflict: false,
					checks: 'ok',
					reviewRequested: true,
					draft: false,
					href: 'https://github.com/nova/pulse-agent/pull/44'
				}
			],
			commits: [
				{
					sha: '5e12b8c',
					message: pick(
						'feat(sensors): lecture température GPU Intel Arc',
						'feat(sensors): read Intel Arc GPU temperature'
					),
					author: 'k.valen',
					at: now - 3 * hr,
					ci: 'ok',
					href: 'https://github.com/nova/pulse-agent/commit/5e12b8c'
				},
				{
					sha: 'c209d44',
					message: pick(
						'fix(net): ignorer les interfaces veth éphémères',
						'fix(net): ignore ephemeral veth interfaces'
					),
					author: 'r.chen',
					at: now - 2 * day,
					ci: 'ok',
					href: 'https://github.com/nova/pulse-agent/commit/c209d44'
				}
			],
			activity: makeActivity([0, 1, 3, 2, 0, 4, 1, 2, 0, 3, 2, 1]),
			traffic: makeTraffic(
				[42, 38, 51, 46, 62, 58, 49, 64, 71, 68, 55, 48, 53, 59],
				[3, 4, 5, 4, 7, 6, 4, 6, 8, 7, 5, 4, 5, 6],
				[
					{ name: 'github.com', count: 312, uniques: 140 },
					{ name: 'selfh.st', count: 164, uniques: 88 }
				],
				[
					{ path: '/nova/pulse-agent', count: 486, uniques: 210 },
					{ path: '/nova/pulse-agent/releases', count: 192, uniques: 94 }
				]
			)
		},
		{
			id: 'kestrel/net-probe',
			owner: 'kestrel',
			name: 'net-probe',
			href: 'https://github.com/kestrel/net-probe',
			branch: 'main',
			isPublic: true,
			error: null,
			stars: 62,
			openIssues: 3,
			release: {
				tag: 'v0.8.2',
				publishedAt: now - 24 * day,
				href: 'https://github.com/kestrel/net-probe/releases/tag/v0.8.2'
			},
			mainCi: 'ok',
			quiet: false,
			reviewCount: 0,
			conflictCount: 0,
			prCount: 0,
			runs: [
				{
					id: '7301',
					name: 'CI // Rust Check',
					branch: 'main',
					isMain: true,
					status: 'ok',
					durationSec: 112,
					at: now - 2 * day,
					sha: 'b44c910',
					href: 'https://github.com/kestrel/net-probe/actions/runs/7301'
				}
			],
			prs: [],
			commits: [
				{
					sha: 'b44c910',
					message: pick(
						'perf(icmp): réduire la gigue de mesure sur IPv6',
						'perf(icmp): reduce IPv6 jitter measurement overhead'
					),
					author: 'a.kestrel',
					at: now - 2 * day,
					ci: 'ok',
					href: 'https://github.com/kestrel/net-probe/commit/b44c910'
				}
			],
			activity: makeActivity([0, 0, 2, 1, 0, 3, 0, 1, 2, 0, 1]),
			traffic: {
				status: 'forbidden',
				viewsTotal: 0,
				viewsUniques: 0,
				clonesTotal: 0,
				clonesUniques: 0,
				days: [],
				referrers: [],
				paths: []
			}
		},
		{
			id: 'orbital/synth-themes',
			owner: 'orbital',
			name: 'synth-themes',
			href: 'https://github.com/orbital/synth-themes',
			branch: 'main',
			isPublic: true,
			error: null,
			stars: 95,
			openIssues: 2,
			release: {
				tag: 'v1.3.0',
				publishedAt: now - 74 * day,
				href: 'https://github.com/orbital/synth-themes/releases/tag/v1.3.0'
			},
			mainCi: 'ok',
			quiet: true,
			reviewCount: 0,
			conflictCount: 0,
			prCount: 0,
			runs: [
				{
					id: '6401',
					name: 'CSS Lint',
					branch: 'main',
					isMain: true,
					status: 'ok',
					durationSec: 24,
					at: now - 74 * day,
					sha: '91de3f0',
					href: 'https://github.com/orbital/synth-themes/actions/runs/6401'
				}
			],
			prs: [],
			commits: [
				{
					sha: '91de3f0',
					message: pick(
						'style(palette): ajuster le contraste ambre OLED',
						'style(palette): tune OLED amber contrast'
					),
					author: 'l.orb',
					at: now - 74 * day,
					ci: 'ok',
					href: 'https://github.com/orbital/synth-themes/commit/91de3f0'
				}
			],
			activity: makeActivity([0, 0, 0, 1, 0, 0, 0, 2, 0, 0, 0, 0, 0]),
			traffic: makeTraffic(
				[14, 18, 12, 15, 22, 19, 16, 14, 21, 17, 13, 15, 18, 16],
				[1, 2, 1, 1, 3, 2, 1, 1, 2, 2, 1, 1, 2, 1],
				[{ name: 'github.com', count: 142, uniques: 74 }],
				[{ path: '/orbital/synth-themes', count: 184, uniques: 92 }]
			)
		}
	];

	return {
		source: 'github',
		provider: 'github',
		authenticated: true,
		selected: 'nova/holo-relay',
		repos,
		summary: {
			total: repos.length,
			failCount: 1,
			reviewCount: 2,
			conflictCount: 1
		}
	};
}

/**
 * @param {string[]} types
 * @param {Set<string>} [offline] Sources simulées hors ligne, pour vérifier cet état.
 * @returns {Record<string, { data: any, status: 'ok' | 'down' }>}
 */
export function fetchMockWidgets(types, offline = new Set()) {
	const lang = language();
	const data = (CACHE[lang] ??= buildDemo(lang));
	return Object.fromEntries(
		types.map((type) => {
			const down = offline.has(type) || !(type in data);
			return [
				type,
				{ data: down ? null : data[type], status: down ? 'down' : 'ok', source: 'mock' }
			];
		})
	);
}
