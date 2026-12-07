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
		['qbittorrent:false', 'prowlarr:false', 'qBittorrent:true', 'Prowlarr:true']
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
	assert.equal(incidents[0].touched.length, 7);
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
		['qbittorrent', 'qBittorrent']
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
		['db>app,App']
	);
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
				{ name: 'qbittorrent', kind: 'container', down: false },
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
				'gluetun tombé, 2 services touchés',
				'critical',
				'Exited (1) · qBittorrent, Prowlarr'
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
