import { test } from 'node:test';
import assert from 'node:assert/strict';
import { impactChain } from '#lib/providers/impact.js';

const LINKS = [
	{ id: 'host', name: 'pve-01', kind: 'host' },
	{ id: 'guest:102', name: 'docker', kind: 'guest', parent: 'host' },
	{ id: 'guest:103', name: 'homeassistant', kind: 'guest', parent: 'host' },
	{ id: 'c:gluetun', name: 'gluetun', kind: 'container', parent: 'guest:102' },
	{ id: 'c:qbittorrent', name: 'qbittorrent', kind: 'container', parent: 'c:gluetun' },
	{ id: 'c:prowlarr', name: 'prowlarr', kind: 'container', parent: 'c:gluetun' },
	{ id: 'c:plex', name: 'plex', kind: 'container', parent: 'guest:102' },
	{ id: 's:qBittorrent', name: 'qBittorrent', kind: 'service', parent: 'c:qbittorrent' },
	{ id: 's:Prowlarr', name: 'Prowlarr', kind: 'service', parent: 'c:prowlarr' },
	{ id: 's:Plex', name: 'Plex', kind: 'service', parent: 'c:plex' }
];
/** @param {Record<string, { down?: boolean, reason?: string }>} downs */
const withDown = (downs) => LINKS.map((link) => ({ ...link, ...downs[link.id] }));

test('impact : une panne commune, une seule racine, et tout ce qui tombe avec elle', () => {
	const incidents = impactChain(
		/** @type {any} */ (
			withDown({
				'c:gluetun': { down: true, reason: 'Exited (1)' },
				's:qBittorrent': { down: true },
				's:Prowlarr': { down: true }
			})
		)
	);
	assert.equal(incidents.length, 1);
	const [incident] = incidents;
	assert.deepEqual(incident.root, { name: 'gluetun', kind: 'container', reason: 'Exited (1)' });
	assert.deepEqual(
		incident.path.map((step) => step.name),
		['pve-01', 'docker']
	);
	assert.deepEqual(
		incident.touched.map((t) => `${t.name}:${t.down}`),
		['qBittorrent:true', 'Prowlarr:true']
	);
});

test('impact : deux pannes sans lien font deux incidents, la plus large d’abord ; rien en panne, rien', () => {
	assert.deepEqual(impactChain(/** @type {any} */ (LINKS)), []);
	const incidents = impactChain(
		/** @type {any} */ (withDown({ 's:Plex': { down: true }, 'guest:102': { down: true } }))
	);
	// Plex est sous l'invité tombé : un seul incident, à la racine.
	assert.deepEqual(
		incidents.map((i) => i.root.name),
		['docker']
	);
	assert.equal(incidents[0].touched.length, 4);
	const apart = impactChain(
		/** @type {any} */ (withDown({ 's:Plex': { down: true }, 'guest:103': { down: true } }))
	);
	assert.deepEqual(
		apart.map((i) => i.root.name),
		['homeassistant', 'Plex']
	);
	// Un parent inconnu ou une boucle ne bloquent rien.
	const odd = impactChain([
		{ id: 'a', name: 'a', kind: 'container', parent: 'b', down: true },
		{ id: 'b', name: 'b', kind: 'container', parent: 'a' },
		{ id: 'c', name: 'c', kind: 'service', parent: 'absent', down: true }
	]);
	assert.deepEqual(odd.map((i) => i.root.name).sort(), ['a', 'c']);
});

test('impact : la carte Services sort ses incidents, de l’invité Docker au tunnel et à ses tuiles', async () => {
	const { groupByManager } = await import('#lib/providers/managers.js');
	const { incidents, hosts, machines } = groupByManager({
		services: [
			{ name: 'qBittorrent', state: 'off', meta: 'injoignable' },
			{ name: 'Plex', state: 'up', meta: '' }
		],
		items: [
			{ name: 'qBittorrent', container: 'qbittorrent' },
			{ name: 'Plex', container: 'plex' }
		],
		containers: [
			{ name: 'gluetun', state: 'failing', reason: 'redémarre en boucle', gateway: true },
			{ name: 'qbittorrent', state: 'running' },
			{ name: 'plex', state: 'running' }
		],
		tunnels: [{ name: 'gluetun', clients: ['qbittorrent'] }],
		guests: [{ id: '102', name: 'docker', kind: 'LXC', status: 'running' }],
		addresses: { 102: '10.0.0.5' },
		dockerIp: '10.0.0.5',
		hostName: 'pve-01'
	});
	// Chaque tuile sous la machine qui la porte, par-delà ses conteneurs : l'invité Docker.
	assert.deepEqual(hosts, { qBittorrent: 'docker', Plex: 'docker' });
	// Son genre, pour la tête de son socle : l'invité qui porte Docker le dit.
	assert.deepEqual(machines, { docker: 'LXC · DOCKER' });
	assert.equal(incidents?.length, 1);
	const [incident] = /** @type {any[]} */ (incidents);
	assert.deepEqual(incident.root, {
		name: 'gluetun',
		kind: 'container',
		reason: 'redémarre en boucle'
	});
	assert.deepEqual(
		incident.path.map((/** @type {any} */ s) => s.name),
		['pve-01', 'docker']
	);
	assert.deepEqual(
		incident.touched.map((/** @type {any} */ t) => t.name),
		['qBittorrent']
	);
});

test('impact : `depends_on` de Compose, un conteneur arrêté dont un autre a besoin emporte les siens', async () => {
	const { mapContainers } = await import('#lib/providers/portainer.js');
	const { groupByManager } = await import('#lib/providers/managers.js');
	const compose = (/** @type {string} */ service, /** @type {string} */ state, depends = '') => ({
		Names: [`/${service}`],
		State: state,
		Labels: {
			'com.docker.compose.project': 'books',
			'com.docker.compose.service': service,
			...(depends ? { 'com.docker.compose.depends_on': depends } : {})
		}
	});
	const { list } = mapContainers([
		compose('db', 'exited'),
		compose('app', 'running', 'db:service_started:false,cache:service_started:false'),
		// Même nom de service, autre projet : pas le même.
		{
			...compose('db', 'running'),
			Names: ['/other-db'],
			Labels: { 'com.docker.compose.project': 'x', 'com.docker.compose.service': 'db' }
		}
	]);
	assert.deepEqual(list.find((c) => c.name === 'app')?.needs, ['db']);
	const { incidents } = groupByManager({
		services: [{ name: 'App', state: 'off', meta: 'injoignable' }],
		items: [{ name: 'App', container: 'app' }],
		containers: list
	});
	assert.deepEqual(
		incidents?.map((i) => `${i.root.name}>${i.touched.map((t) => t.name).join(',')}`),
		['db>App']
	);
});

test('impact : une dépendance non déclarée, trouvée dans les variables ou le journal, réunit deux pannes', async () => {
	const { groupByManager, mentionOf } = await import('#lib/providers/managers.js');
	const candidates = [{ name: 'shop-db-1', service: 'db' }, { name: 'api' }];
	assert.equal(
		mentionOf({ env: ['DATABASE_URL=postgres://u:p@db:5432/x'], lines: [] }, candidates),
		'shop-db-1'
	);
	assert.equal(
		mentionOf({ env: ['PATH=/usr/bin'], lines: ['ERROR: cannot reach api:80'] }, candidates),
		'api'
	);
	assert.equal(mentionOf({ env: [], lines: ['connected to db:5432'] }, candidates), 'shop-db-1');
	// Le nom de la variable ne compte pas, ni un mot qui ne fait que contenir le nom.
	assert.equal(
		mentionOf({ env: ['API=1'], lines: ['rapid restart', 'myapi down'] }, candidates),
		undefined
	);

	const containers = [
		{ name: 'api', state: 'failing', reason: 'code 2' },
		{ name: 'front', state: 'failing', reason: 'code 1' }
	];
	const services = [{ name: 'Front', state: 'off', meta: 'injoignable' }];
	const items = [{ name: 'Front', container: 'front' }];
	const roots = (/** @type {Record<string, string>} */ hints) =>
		groupByManager({ services, items, containers, hints }).incidents?.map(
			(i) => `${i.root.name}>${i.touched.map((t) => t.name).join(',')}`
		);
	assert.deepEqual(roots({}), ['front>Front', 'api>']);
	assert.deepEqual(roots({ front: 'api' }), ['api>Front']);
	// A nomme B et B nomme A : l'un des deux reste racine, aucun ne disparaît.
	assert.equal(roots({ front: 'api', api: 'front' })?.length, 1);
});

test('impact : une tuile jointe par un reverse proxy dépend de son amont, pas du proxy', async () => {
	const { groupByManager } = await import('#lib/providers/managers.js');
	const { npmRoutes, traefikRoutes } = await import('#lib/providers/proxies.js');
	const routes = traefikRoutes(
		[
			{ name: 'wiki@file', rule: 'Host(`Wiki.example.org`)', service: 'wiki' },
			{ name: 'off@file', rule: 'Host(`off.example.org`)', service: 'off', status: 'disabled' }
		],
		[{ name: 'wiki@file', loadBalancer: { servers: [{ url: 'http://web:80' }] } }]
	);
	assert.deepEqual(routes, [{ host: 'wiki.example.org', upstream: 'http://web:80' }]);
	assert.deepEqual(
		npmRoutes([
			{
				enabled: 1,
				domain_names: ['git.example.org'],
				forward_host: '192.0.2.5',
				forward_port: 3000
			},
			{ enabled: 0, domain_names: ['old.example.org'], forward_host: 'x' }
		]),
		[{ host: 'git.example.org', upstream: 'http://192.0.2.5:3000' }]
	);
	const containers = [
		{ name: 'proxy', state: 'running', ports: [443] },
		{ name: 'web', state: 'failing', reason: 'code 2' }
	];
	const state = {
		services: [{ name: 'Wiki', state: 'off', meta: 'HTTP 502' }],
		items: [{ name: 'Wiki', href: 'https://wiki.example.org' }],
		containers
	};
	const roots = (/** @type {any[]} */ routes) =>
		groupByManager({ ...state, routes }).incidents?.map(
			(i) => `${i.root.name}>${i.touched.map((t) => t.name).join(',')}`
		);
	assert.deepEqual(roots([]), ['web>', 'Wiki>']);
	assert.deepEqual(roots(routes), ['web>Wiki']);
});

test('alertes : les tuiles tombées avec la racine d’un incident se taisent, la racine parle pour elles', async () => {
	const { foldIncidents } = await import('#lib/providers/alerts.js');
	const alerts = /** @type {any[]} */ ([
		{
			id: 'service:qBittorrent',
			title: 'qBittorrent ne répond plus',
			meta: '',
			severity: 'warning'
		},
		{ id: 'service:Prowlarr', title: 'Prowlarr ne répond plus', meta: '', severity: 'critical' },
		{ id: 'disk:nas', title: 'Stockage nas à 95 %', meta: '', severity: 'warning' }
	]);
	const folded = foldIncidents(alerts, [
		{
			root: { name: 'gluetun', kind: 'container', reason: 'Exited (1)' },
			path: [],
			touched: [
				{ name: 'flaresolverr', kind: 'container', down: false },
				{ name: 'qBittorrent', kind: 'service', down: true },
				{ name: 'Prowlarr', kind: 'service', down: true }
			]
		}
	]);
	assert.deepEqual(
		folded.map((a) => [a.id, a.title, a.severity, a.meta]),
		[
			['disk:nas', 'Stockage nas à 95 %', 'warning', ''],
			[
				'incident:gluetun',
				'gluetun tombé, 3 services touchés',
				'critical',
				'Exited (1) · flaresolverr, qBittorrent, Prowlarr'
			]
		]
	);
	// Rien de tombé avec elle : la liste ne change pas.
	assert.equal(
		foldIncidents(alerts, [{ root: { name: 'x', kind: 'container' }, path: [], touched: [] }]),
		alerts
	);
});

test('socles par hôte : la machine de chaque carte, sinon sa rubrique', async () => {
	const { hostOfCard } = await import('../src/lib/widgets/host.js');
	const instances = [
		{ name: 'proxmox', kind: 'proxmox' },
		{ name: 'nas', kind: 'unraid' },
		{ name: 'radarr', kind: 'radarr' },
		{ name: 'tautulli', kind: 'tautulli' }
	];
	const hosts = { Radarr: 'docker' };
	const machines = { docker: 'LXC · DOCKER' };
	const host = (/** @type {string} */ dataKey, category = 'media') =>
		hostOfCard({ type: dataKey.split('@')[0], dataKey }, { instances, hosts, machines, category });
	assert.deepEqual(host('node@nas', 'infra'), { name: 'NAS', badge: 'UNRAID', machine: true });
	assert.deepEqual(host('node', 'infra'), { name: 'PROXMOX', badge: '', machine: true });
	assert.deepEqual(host('requests@radarr'), {
		name: 'DOCKER',
		badge: 'LXC · DOCKER',
		machine: true
	});
	// Ni AILLEURS ni TRANSVERSAL : une carte sans machine rejoint sa rubrique.
	assert.equal(host('plex-now@tautulli').name, 'MAISON & MÉDIAS');
	assert.equal(host('plex-now@tautulli+jellyfin').name, 'MAISON & MÉDIAS');
	assert.equal(host('certificates', 'network').name, 'RÉSEAU & ACCÈS');
	assert.deepEqual(host('links', 'tools'), { name: 'OUTILS', badge: '', machine: false });
});

test('switchedOff : un service ou un incident déclaré éteint coupe son alerte', async () => {
	const { buildAlerts } = await import('#lib/providers/alerts.js');
	const { groupByManager } = await import('#lib/providers/managers.js');
	const alerts = buildAlerts(
		{
			services: [
				{ name: 'Jellyfin', state: 'off', meta: 'injoignable', severity: 'critical' },
				{ name: 'Sonarr', state: 'off', meta: 'injoignable', severity: 'warning' }
			]
		},
		{ switchedOff: ['service:Jellyfin'] }
	);
	assert.deepEqual(
		alerts.map((a) => a.id),
		['service:Sonarr']
	);
	const grouped = groupByManager({
		services: [{ name: 'App', state: 'off', meta: 'injoignable' }],
		items: [{ name: 'App', container: 'app' }],
		containers: [{ name: 'app', state: 'failing', reason: 'exited' }],
		quietGuests: ['container:app', 'service:App']
	});
	assert.deepEqual(grouped.incidents, []);
});

test('impact : multi-parents (2e depends_on, tunnel + db, mentions multiples) et lanesOf boîte noire', async () => {
	const { groupByManager, mentionsOf } = await import('#lib/providers/managers.js');
	const { lanesOf } = await import('#lib/blackbox/blackbox.js');
	const containers = [
		{ name: 'db', state: 'running' },
		{ name: 'redis', state: 'stopped', status: 'arrêté' },
		{ name: 'app', state: 'failing', reason: 'code 1', needs: ['db', 'redis'] }
	];
	const services = [{ name: 'App', state: 'off', meta: 'injoignable' }];
	const items = [{ name: 'App', container: 'app' }];
	const { incidents, chain } = groupByManager({ services, items, containers });
	assert.deepEqual(
		incidents?.map((i) => `${i.root.name}>${i.touched.map((t) => t.name).join(',')}`),
		['redis>App']
	);
	const appLink = chain?.find((l) => l.id === 'container:app');
	assert.ok(appLink && chain);
	const lanes = lanesOf(chain, appLink, 1000);
	assert.equal(lanes.find((l) => l.root)?.id, 'container:redis');
	assert.ok(lanes.some((l) => l.id === 'container:app'));

	// Tunnel sain + db tombée : app est rattachée à db.
	const viaVpn = groupByManager({
		services,
		items,
		tunnels: [{ name: 'vpn', clients: ['app'] }],
		containers: [
			{ name: 'vpn', state: 'running' },
			{ name: 'db', state: 'failing', reason: 'code 137' },
			{ name: 'app', state: 'failing', reason: 'code 1', needs: ['db'] }
		]
	});
	assert.deepEqual(
		viaVpn.incidents?.map((i) => `${i.root.name}>${i.touched.map((t) => t.name).join(',')}`),
		['db>App']
	);

	// mentionsOf retourne toutes les correspondances sans doublon.
	assert.deepEqual(
		mentionsOf({ env: ['URL=http://api:80', 'CACHE=redis:6379'], lines: ['retry api:80'] }, [
			{ name: 'api' },
			{ name: 'redis' },
			{ name: 'autre' }
		]),
		['api', 'redis']
	);
});

test('impact : un conteneur et la tuile qu’il sert ne comptent qu’une fois, partout le même nombre', async () => {
	const { groupByManager } = await import('#lib/providers/managers.js');
	const { foldIncidents } = await import('#lib/providers/alerts.js');
	const services = ['Séries', 'Radarr', 'Gluetun'].map((name) => ({
		name,
		state: 'off',
		meta: ''
	}));
	const { incidents = [] } = groupByManager({
		services: [...services, { name: 'Lidarr', state: 'up', meta: '' }],
		items: [
			{ name: 'Séries', container: 'sonarr' },
			{ name: 'Radarr', container: 'radarr' },
			{ name: 'Gluetun', container: 'gluetun' },
			{ name: 'Lidarr', container: 'lidarr' }
		],
		containers: [
			{ name: 'gluetun', state: 'failing', reason: 'code 1' },
			...['sonarr', 'radarr', 'flaresolverr'].map((name) => ({ name, state: 'running' })),
			{ name: 'lidarr', state: 'failing', reason: 'code 1' }
		],
		tunnels: [{ name: 'gluetun', clients: ['sonarr', 'radarr', 'flaresolverr', 'lidarr'] }]
	});
	assert.equal(incidents.length, 1);
	// Le conteneur d'une tuile garde son nom, pour ouvrir ses cartes ; sans tuile, il compte toujours.
	assert.deepEqual(
		[...incidents[0].touched].sort((a, b) => a.name.localeCompare(b.name)),
		[
			{ name: 'flaresolverr', kind: 'container', down: false },
			{ name: 'Gluetun', kind: 'service', down: true },
			{ name: 'Lidarr', kind: 'service', down: true, container: 'lidarr' },
			{ name: 'Radarr', kind: 'service', down: true, container: 'radarr' },
			{ name: 'Séries', kind: 'service', down: true, container: 'sonarr' }
		]
	);
	// L'alerte dit le même nombre et fait taire les mêmes tuiles, celle du nom de la racine comprise.
	const folded = foldIncidents(
		services.map(({ name }) => ({
			id: `service:${name}`,
			title: name,
			meta: '',
			severity: /** @type {const} */ ('critical')
		})),
		incidents
	);
	assert.deepEqual(
		folded.map((alert) => [alert.id, alert.title]),
		[['incident:gluetun', 'gluetun tombé, 5 services touchés']]
	);
});

test('impact : la panne du conteneur passe à sa tuile, et le même nom sur deux hôtes reste deux', () => {
	const [incident] = impactChain([
		{ id: 'root', name: 'docker', kind: 'guest', down: true },
		{ id: 'c:a', name: 'sonarr', kind: 'container', parent: 'root', down: true },
		{ id: 's:a', name: 'Sonarr', kind: 'service', parent: 'c:a' },
		// Un autre « sonarr », sans lien avec la tuile du premier.
		{ id: 'c:b', name: 'sonarr', kind: 'container', parent: 'root' },
		// Deux tuiles pour un conteneur : deux services.
		{ id: 'c:c', name: 'web', kind: 'container', parent: 'root' },
		{ id: 's:c1', name: 'Wiki', kind: 'service', parent: 'c:c' },
		{ id: 's:c2', name: 'Blog', kind: 'service', parent: 'c:c' }
	]);
	assert.deepEqual(incident.touched, [
		{ name: 'sonarr', kind: 'container', down: false },
		{ name: 'Sonarr', kind: 'service', down: true, container: 'sonarr' },
		{ name: 'Wiki', kind: 'service', down: false, container: 'web' },
		{ name: 'Blog', kind: 'service', down: false, container: 'web' }
	]);
});

test('impact : montages partagés (NFS/SMB) regroupés quand >= 2 conteneurs tombent sans parent commun', async () => {
	const { groupByManager } = await import('#lib/providers/managers.js');
	const { storageMounts } = await import('#lib/providers/portainer.js');
	assert.deepEqual(
		storageMounts({
			Mounts: [
				{ Type: 'bind', Source: '/mnt/nas/photos/' },
				{ Type: 'bind', Source: '/mnt/nas/app.py' },
				{ Type: 'bind', Source: '/etc/localtime' },
				{ Type: 'volume', Name: 'pgdata' }
			]
		}),
		['/mnt/nas/photos', 'volume:pgdata']
	);

	// Deux conteneurs sous /mnt/nas tombent : une seule racine /mnt/nas.
	const both = groupByManager({
		services: [
			{ name: 'Photos', state: 'off', meta: 'err' },
			{ name: 'Musique', state: 'off', meta: 'err' }
		],
		items: [
			{ name: 'Photos', container: 'photos' },
			{ name: 'Musique', container: 'musique' }
		],
		containers: [
			{ name: 'photos', state: 'failing', reason: 'code 1', mounts: ['/mnt/nas/photos'] },
			{ name: 'musique', state: 'failing', reason: 'code 1', mounts: ['/mnt/nas/music'] }
		]
	});
	assert.equal(both.incidents?.length, 1);
	assert.equal(both.incidents?.[0].root.name, '/mnt/nas');
	assert.equal(both.incidents?.[0].root.kind, 'mount');
	assert.deepEqual(both.incidents?.[0].touched.map((t) => t.name).sort(), ['Musique', 'Photos']);

	// Un seul conteneur tombe : le montage n'est pas accusé.
	const one = groupByManager({
		services: [
			{ name: 'Photos', state: 'off', meta: 'err' },
			{ name: 'Musique', state: 'up', meta: 'ok' }
		],
		items: [
			{ name: 'Photos', container: 'photos' },
			{ name: 'Musique', container: 'musique' }
		],
		containers: [
			{ name: 'photos', state: 'failing', reason: 'code 137', mounts: ['/mnt/nas'] },
			{ name: 'musique', state: 'running', mounts: ['/mnt/nas'] }
		]
	});
	assert.deepEqual(
		one.incidents?.map((i) => i.root.name),
		['photos']
	);

	// db tombe et entraîne app (qui partage le même montage) : db reste racine.
	const parentDown = groupByManager({
		services: [{ name: 'App', state: 'off', meta: 'err' }],
		items: [{ name: 'App', container: 'app' }],
		containers: [
			{ name: 'db', state: 'failing', reason: 'code 1', mounts: ['/mnt/nas'] },
			{ name: 'app', state: 'failing', reason: 'code 1', needs: ['db'], mounts: ['/mnt/nas'] }
		]
	});
	assert.deepEqual(
		parentDown.incidents?.map((i) => i.root.name),
		['db']
	);
});

test('caddyRoutes : blocs de site, matchers nommés, handle et reverse_proxy en ligne', async () => {
	const { caddyRoutes } = await import('#lib/providers/caddy.js');
	const routes = caddyRoutes(`
{
	metrics { per_host }
}
(common) {
	reverse_proxy ignored:9999
}
*.example.org {
	# commentaire
	@wiki host wiki.example.org
	handle @wiki {
		reverse_proxy banc-web:80
	}
	@multi host a.example.org b.example.org
	handle @multi {
		reverse_proxy https://10.0.0.2:8080 {
			transport http
		}
	}
	@inline host inline.example.org
	reverse_proxy @inline api:3000
}
https://direct.example.org:443 {
	reverse_proxy direct:5000
}
`);
	assert.deepEqual(routes, [
		{ host: 'wiki.example.org', upstream: 'http://banc-web:80' },
		{ host: 'a.example.org', upstream: 'https://10.0.0.2:8080' },
		{ host: 'b.example.org', upstream: 'https://10.0.0.2:8080' },
		{ host: 'inline.example.org', upstream: 'http://api:3000' },
		{ host: 'direct.example.org', upstream: 'http://direct:5000' }
	]);
});
