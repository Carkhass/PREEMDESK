import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mock, test } from 'node:test';
import { EditsSchema } from '#lib/config/schema.js';
import { readProbe, readProbeError } from '#lib/providers/probe.server.js';
import { parseAppearance } from '#lib/theme/appearance.js';
import * as v from 'valibot';
import { monthDays } from '#lib/widgets/releases/month.js';
import {
	curvesOf,
	entitySpecs,
	homeAlerts,
	mapCatalog,
	mapHome,
	wantedEntities
} from '#lib/providers/homeassistant.js';
import assert from 'node:assert/strict';
import { parseConfigText } from '#lib/config/parse.js';
import { applyMetrics, pingState } from '#lib/providers/http-ping.js';
import { visibleLines } from '#lib/widgets/terminal/sources.js';
import { createMinuteHistory, parseTemperatures } from '#lib/providers/sensors.js';
import {
	applyAlertsToServices,
	buildAlerts,
	containersAlert,
	createAlertTracker,
	severityOf,
	severityChoices,
	stuckTorrentsAlert,
	tileOf
} from '#lib/providers/alerts.js';
import {
	buildGraph,
	diffGraph,
	discoverGraph,
	ipOfUrl,
	pickAddress,
	joinGuests,
	stateOf
} from '#lib/providers/graph.js';
import { parseCaddyMetrics } from '#lib/providers/caddy.js';
import { createRates } from '#lib/providers/rates.js';
import { diffEvents, tickerItems } from '#lib/providers/events.js';
import {
	cameraHeight,
	createFrigate,
	eventLabel,
	mapCameras,
	pickStream,
	EVENT_ID
} from '#lib/providers/frigate.js';
import { jsonClient, splitLogin } from '#lib/providers/json.js';
import {
	mapCalendar,
	mapCounters,
	mapPlex,
	mapReleases,
	mergeNowPlaying
} from '#lib/providers/media.js';
import {
	createJellyfin,
	jellyfinHeaders,
	jellyfinTitle,
	mapJellyfinHistory,
	mapJellyfinSessions
} from '#lib/providers/jellyfin.js';
import { mapAdguard, mapNetwork } from '#lib/providers/network.js';
import { machineRows } from '#lib/providers/zoom.js';
import { mergeGuests, mergeNodes, mergeStorage } from '#lib/providers/merge.js';
import { createPihole, mapPihole } from '#lib/providers/pihole.js';
import { forgetSessions } from '#lib/providers/sessions.js';
import { mapUnraidGuests, mapUnraidNode, mapUnraidStorage } from '#lib/providers/unraid.js';
import { createQbittorrent, mapTorrents } from '#lib/providers/qbittorrent.js';
import { NoteConflict, readNote, writeNote } from '#lib/providers/notes.server.js';
import {
	containerProblem,
	createContainerTraffic,
	createDocker,
	createPortainer,
	dockerEndpoint,
	labelledServices,
	labelledSources,
	mapContainers,
	networkBytes,
	shortStatus,
	tunnelClients,
	watchedContainers,
	withLabelled
} from '#lib/providers/portainer.js';
import {
	createProxmox,
	mapGuests,
	mapNode,
	mapStorage,
	mapTraffic,
	reduceSeries,
	rrdTtl
} from '#lib/providers/proxmox.js';
import { groupByManager } from '#lib/providers/managers.js';
import { fetchMockWidgets } from '#lib/providers/mock.js';
import { CARD_FIELDS } from '#lib/widgets/fields.js';
import { CONFIG } from '#lib/config/defaults.js';

const GO = 1024 ** 3;

const STATUS = {
	cpu: 0.14,
	wait: 0.033,
	uptime: 86400,
	loadavg: ['0.07', '0.1', '0.1'],
	memory: { used: 15 * GO, total: 31 * GO },
	swap: { used: 0, total: 8 * GO },
	rootfs: { used: 10 * GO, total: 100 * GO },
	cpuinfo: { cores: 6, cpus: 12 },
	pveversion: 'pve-manager/9.1.1/abc'
};

const METRICS = `# HELP node_hwmon_temp_celsius Hardware monitor for temperature
node_hwmon_chip_names{chip="nvme_nvme0",chip_name="nvme"} 1
node_hwmon_chip_names{chip="platform_coretemp_0",chip_name="coretemp"} 1
node_hwmon_sensor_label{chip="platform_coretemp_0",label="Core 0",sensor="temp2"} 1
node_hwmon_sensor_label{chip="platform_coretemp_0",label="Package id 0",sensor="temp1"} 1
node_hwmon_temp_celsius{chip="nvme_nvme0",sensor="temp1"} 49.85
node_hwmon_temp_celsius{chip="platform_coretemp_0",sensor="temp1"} 56
node_hwmon_temp_celsius{chip="platform_coretemp_0",sensor="temp2"} 70
`;

test('une source hors ligne ne renvoie aucune donnée', () => {
	const widgets = fetchMockWidgets(['node', 'guests', 'inconnu'], new Set(['guests']));
	assert.equal(widgets.node.status, 'ok');
	assert.ok(widgets.node.data);
	assert.deepEqual(widgets.guests, { data: null, status: 'down', source: 'mock' });
	assert.equal(widgets.inconnu.status, 'down');
});

test('les données factices sont complètes et sans NaN', () => {
	const all = fetchMockWidgets(CONFIG.layouts.mobile.widgets.filter((type) => type !== 'tabs'));
	for (const [type, widget] of Object.entries(all)) assert.equal(widget.status, 'ok', type);
	assert.ok(!JSON.stringify(all).includes('NaN'));
});

// Sans clé, la carte Compteurs de la démo plantait (`each_key_duplicate`) et sa roue crantée ne masquait rien.
test('chaque compteur factice porte la clé de sa case, comme mapCounters', () => {
	/** @type {{ key: string }[]} */
	const items = fetchMockWidgets(['counters']).counters.data.items;
	const keys = items.map((item) => item.key);
	assert.equal(new Set(keys).size, keys.length);
	assert.ok(
		keys.every((key) => CARD_FIELDS.counters.some(([field]) => field === key)),
		keys.join()
	);
});

test('docker : les clients se rattachent à leur tunnel, un conteneur arrêté ne se relève pas', () => {
	const docker = mapContainers([
		{ Id: 'g1', Names: ['/gluetun'], Image: 'qmcgaw/gluetun', State: 'running', environment: 3 },
		{
			Id: 'g2',
			Names: ['/vpn2'],
			Image: 'ghcr.io/qdm12/gluetun:v3',
			State: 'exited',
			Status: 'Exited (0)'
		},
		{
			Id: 'a',
			Names: ['/qbittorrent'],
			State: 'running',
			HostConfig: { NetworkMode: 'container:g1' }
		},
		{
			Id: 'b',
			Names: ['/prowlarr'],
			State: 'running',
			HostConfig: { NetworkMode: 'container:g1' }
		},
		{
			Id: 'c',
			Names: ['/flaresolverr'],
			State: 'running',
			HostConfig: { NetworkMode: 'container:g1' }
		},
		{ Id: 'd', Names: ['/web'], State: 'running', HostConfig: { NetworkMode: 'bridge' } },
		{ Id: 'e', Names: ['/autre'], State: 'running', environment: 4 }
	]);
	assert.deepEqual(docker.vpn?.tunnels, [
		{ name: 'gluetun', clients: ['qbittorrent', 'prowlarr', 'flaresolverr'] },
		{ name: 'vpn2', clients: [] }
	]);
	assert.deepEqual(tunnelClients(docker), {
		'docker.gluetun.clients': 'qbittorrent, prowlarr +1',
		// La liste entière, pour le Plan 2D.
		'docker.gluetun.clients.all': 'qbittorrent, prowlarr, flaresolverr',
		'docker.vpn2.clients': ''
	});
	// Les tunnels en marche et ce que la config cite, rien d'autre.
	assert.deepEqual(
		watchedContainers(docker, [
			'docker.autre.down',
			'caddy.total',
			undefined,
			'docker.absent.up'
		]).map((ref) => ref.name),
		['gluetun', 'autre']
	);
	assert.deepEqual(watchedContainers(docker)[0], { name: 'gluetun', id: 'g1', environment: 3 });
	assert.equal(mapContainers([{ Names: ['/web'], State: 'running' }]).vpn, null);
	assert.deepEqual(watchedContainers(null), []);
	assert.deepEqual(tunnelClients(null), {});

	// Un réseau prêté par un conteneur quelconque, nommé plutôt que désigné par son identifiant : rattaché
	// aussi, sans devenir une sortie VPN dans le graphe.
	const shared = mapContainers([
		{ Id: 't1', Names: ['/ts-sidecar'], Image: 'tailscale/tailscale', State: 'running' },
		{
			Id: 'n',
			Names: ['/nginx'],
			State: 'running',
			Ports: [{ PublicPort: 8080 }],
			HostConfig: { NetworkMode: 'container:ts-sidecar' }
		}
	]);
	assert.deepEqual(shared.vpn?.tunnels, [{ name: 'ts-sidecar', clients: ['nginx'], vpn: false }]);
	assert.deepEqual(
		shared.list.map(({ name, gateway }) => `${name}:${gateway}`),
		['ts-sidecar:true', 'nginx:false']
	);
	const graph = discoverGraph({ vpn: { ip: '', tunnels: shared.vpn?.tunnels ?? [] } });
	assert.ok(!graph.nodes.some((node) => node.kind === 'vpn' || node.id === 'internet'));
});

test('docker : les compteurs additionnent les réseaux, un conteneur sans réseau ne donne rien', async () => {
	assert.deepEqual(
		networkBytes({
			networks: { eth0: { rx_bytes: 10, tx_bytes: 1 }, eth1: { rx_bytes: 5, tx_bytes: 2 } }
		}),
		{ down: 15, up: 3 }
	);
	assert.equal(networkBytes({ read: '...' }), null);
	assert.equal(networkBytes({ networks: {} }), null);
	assert.equal(networkBytes(null), null);

	/** @type {string[]} */
	const asked = [];
	const traffic = createContainerTraffic(
		{ url: 'https://p', key: 'k' },
		/** @type {any} */ (
			async (/** @type {string} */ url) => {
				asked.push(url);
				if (url.includes('/casse/')) throw new Error('HTTP 500');
				return { networks: { eth0: { rx_bytes: 7, tx_bytes: 8 } } };
			}
		)
	);
	assert.deepEqual(
		await traffic([
			{ name: 'a', id: 'bon', environment: 3 },
			{ name: 'b', id: 'casse', environment: 3 }
		]),
		{ a: { down: 7, up: 8 }, b: null }
	);
	assert.equal(
		asked[0],
		'https://p/api/endpoints/3/docker/containers/bon/stats?stream=false&one-shot=true'
	);
});

test('docker : le graphe chiffre le tunnel et y affiche ses clients', () => {
	const { links, nodes } = buildGraph(
		{
			nodes: [
				{ id: 'internet', kind: 'internet', name: 'INTERNET' },
				{ id: 'g', kind: 'vpn', name: 'G', metric: 'docker.g.clients' }
			],
			links: [
				{ from: 'internet', to: 'g', kind: 'vpn', metric: 'docker.g.down', views: ['entrant'] },
				{ from: 'g', to: 'internet', kind: 'vpn', metric: 'docker.muet.up' }
			]
		},
		{
			metrics: { 'docker.g.clients': 'qbittorrent' },
			measures: { 'docker.g.down': 2048, 'docker.muet.up': null }
		}
	);
	assert.equal(links[0].rate, 2048);
	assert.ok(links[0].text);
	// Sans relevé, le trait reste sans chiffre.
	assert.equal(links[1].rate, null);
	assert.equal(links[1].text, '');
	assert.match(nodes.find((n) => n.id === 'g')?.sub ?? '', /qbittorrent/);
});

test("graphe : l'état d'un nœud peut venir d'un conteneur, sans panne affirmée sans preuve", () => {
	const containers = {
		failing: [{ name: 'casse' }],
		refs: [{ name: 'caddy' }]
	};
	/** @param {string} reference @param {any} [docker] */
	const of = (reference, docker = containers) => stateOf(reference, { containers: docker });
	assert.equal(of('container:caddy'), 'up');
	assert.equal(of('container:casse'), 'down');
	// Arrêté proprement ou supprimé, ou Portainer muet : on ne sait pas.
	assert.equal(of('container:parti'), 'unknown');
	assert.equal(of('container:caddy', null), 'unknown');
	assert.equal(
		parseConfigText(
			`topology:
  nodes:
    - { id: a, kind: proxy, name: A, status: "container:caddy" }
layouts:
  desktop:
    columns: [1fr]
    widgets: []
`,
			{}
		).errors.length,
		0
	);
});

test('gestionnaires : chaque service trouve sa place, le reste reste visible', () => {
	/** @param {string} name @param {string} [state] */
	const service = (name, state = 'up') => ({ name, state, meta: '1 ms' });
	const { managers, services } = groupByManager({
		services: [
			service('Sonarr'),
			service('Calibre'),
			service('Mon app'),
			service('Plex'),
			service('Domotique'),
			service('Hyperviseur'),
			service('NAS'),
			service('Prowlarr'),
			service('Web')
		],
		items: [
			{ name: 'Sonarr', href: 'https://sonarr.example.com' },
			{ name: 'Calibre', ping: 'http://10.0.0.21:8083', href: 'https://x.example.com' },
			{ name: 'Mon app', href: 'https://y.example.com', container: 'autre-nom' },
			{ name: 'Plex', ping: 'http://10.0.0.66:32400', href: 'https://p.example.com' },
			{ name: 'Domotique', href: 'https://d.example.com', guest: 100 },
			{ name: 'Hyperviseur', href: 'https://10.0.0.7:8006' },
			{ name: 'NAS', href: 'http://10.0.0.2/' },
			{ name: 'Prowlarr', ping: 'http://10.0.0.21:9696', href: 'https://z.example.com' },
			{ name: 'Web', ping: 'http://10.0.0.21:9999', href: 'https://w.example.com' }
		],
		containers: [
			{ name: 'sonarr', state: 'running' },
			{ name: 'calibre-web', state: 'running', ports: [8083] },
			{ name: 'autre-nom', state: 'failing', reason: 'arrêté, code 1' },
			{ name: 'gluetun', state: 'running', ports: [9696], gateway: true },
			{ name: 'caddy', state: 'failing', reason: 'unhealthy' },
			{ name: 'tache', state: 'stopped', status: 'Exited (0)' }
		],
		dockerIp: '10.0.0.21',
		guests: [
			{ id: '100', name: 'haos', kind: 'VM', status: 'running' },
			{ id: '101', name: 'plex-lxc', kind: 'LXC', status: 'running' },
			{ id: '102', name: 'docker', kind: 'LXC', status: 'running' },
			{ id: '105', name: 'proxy', kind: 'LXC', status: 'stopped' }
		],
		addresses: { 100: '10.0.0.60', 101: '10.0.0.66', 102: '10.0.0.21' },
		hostIp: '10.0.0.7'
	});
	const of = (/** @type {string} */ id) => managers.find((m) => m.id === id);

	// Par nom, par nom forcé, par port publié, ou à défaut par l'adresse de l'hôte Docker.
	assert.deepEqual(of('portainer')?.services, ['Sonarr', 'Calibre', 'Mon app', 'Prowlarr', 'Web']);
	// Par nom forcé, par adresse d'invité, ou parce que c'est l'hyperviseur lui-même.
	assert.deepEqual(of('proxmox')?.services, ['Plex', 'Domotique', 'Hyperviseur']);
	assert.deepEqual(of('other')?.services, ['NAS']);

	// Ce qui n'a pas de service reste affiché ; le port d'un tunnel ne lui retire pas sa pastille.
	assert.deepEqual(
		of('portainer')?.dots.map((d) => [d.name, d.state, d.meta]),
		[
			['gluetun', 'up', ''],
			['caddy', 'off', 'unhealthy'],
			['tache', 'stopped', 'Exited (0)']
		]
	);
	// L'hôte Docker reste une pastille ; un invité arrêté est en panne, faute de savoir si c'est voulu.
	assert.deepEqual(
		of('proxmox')?.dots.map((d) => [d.name, d.state, d.meta]),
		[
			['docker', 'up', 'LXC 102'],
			['proxy', 'off', 'LXC 105 · arrêté']
		]
	);
	// La panne du conteneur prime sur le ping, et se compte.
	const app = services.find((s) => s.name === 'Mon app');
	assert.equal(app?.state, 'off');
	assert.equal(app?.meta, 'arrêté, code 1');
	assert.equal(of('portainer')?.up, 5);
	assert.equal(of('portainer')?.total, 8);
	assert.equal(of('proxmox')?.up, 4);
	assert.equal(of('proxmox')?.total, 5);
});

test("gestionnaires : un invité déclaré éteint n'est plus une panne", () => {
	const guests = [{ id: '105', name: 'proxy', kind: 'LXC', status: 'stopped' }];
	const dots = (/** @type {string[]} */ quietGuests) =>
		groupByManager({ services: [], guests, quietGuests }).managers[0].dots;
	assert.equal(dots([])[0].state, 'off');
	assert.deepEqual(dots(['105'])[0], { name: 'proxy', state: 'stopped', meta: 'LXC 105 · éteint' });
});

test('gestionnaires : sans gestionnaire, la liste reste à plat', () => {
	const services = [{ name: 'A', state: 'up' }];
	assert.deepEqual(groupByManager({ services }), { services, managers: [] });
	const noDocker = groupByManager({ services, guests: [], items: [] });
	assert.deepEqual(
		noDocker.managers.map((m) => m.id),
		['proxmox', 'other']
	);
});

test('docker : la durée de marche tient sur une pastille', () => {
	assert.equal(shortStatus('Up 15 hours'), '15 h');
	assert.equal(shortStatus('Up 3 days (healthy)'), '3 j');
	assert.equal(shortStatus('Up About an hour'), '1 h');
	assert.equal(shortStatus('Up About a minute'), '1 min');
	assert.equal(shortStatus('Up 2 weeks'), '2 sem');
	assert.equal(shortStatus('Up 4 months'), '4 mois');
	assert.equal(shortStatus('Up Less than a second'), '< 1 min');
	assert.equal(shortStatus('Exited (0) 3 hours ago'), 'arrêté');
	// Un format inconnu reste lisible plutôt que de disparaître.
	assert.equal(shortStatus('Up longtemps'), 'longtemps');
	assert.equal(shortStatus('Created'), 'Created');
	assert.equal(shortStatus(''), '');
});

test('docker : la liste affichée ne garde ni identifiant ni conteneur ignoré', () => {
	const { list } = mapContainers(
		[
			{
				Id: 'secret',
				Names: ['/web'],
				Image: 'nginx',
				State: 'running',
				Status: 'Up 2 days',
				Ports: [{ PublicPort: 80 }, { PrivatePort: 81 }]
			},
			{ Id: 'b', Names: ['/job'], State: 'exited', Status: 'Exited (1) now' },
			{ Id: 'c', Names: ['/voulu'], State: 'exited', Status: 'Exited (2) now' },
			{ Id: 'd', Names: ['/fini'], State: 'exited', Status: 'Exited (0) now' }
		],
		['voulu']
	);
	assert.deepEqual(list, [
		{ name: 'web', state: 'running', status: '2 j', ports: [80], gateway: false },
		{
			name: 'job',
			state: 'failing',
			reason: 'arrêté, code 1',
			status: 'arrêté',
			ports: [],
			gateway: false
		},
		{ name: 'fini', state: 'stopped', status: 'arrêté', ports: [], gateway: false }
	]);
});

test('topologie : un nœud non surveillé ne déclenche plus rien', () => {
	const graph = {
		nodes: [
			{ id: 'a', kind: 'proxy', name: 'A', status: 'service:Mort' },
			{ id: 'b', kind: 'proxy', name: 'B' }
		],
		links: [{ from: 'b', to: 'a', kind: 'https' }]
	};
	const state = { services: [{ name: 'Mort', state: 'off' }] };
	const watched = buildGraph(graph, state);
	assert.equal(watched.nodes.find((n) => n.id === 'a')?.state, 'down');
	assert.equal(watched.links[0].down, true);

	const quiet = buildGraph(graph, { ...state, unwatched: ['a'] });
	const node = quiet.nodes.find((n) => n.id === 'a');
	assert.equal(node?.state, 'unknown');
	assert.equal(node?.unwatched, true);
	assert.equal(quiet.links[0].down, false);
	assert.equal(quiet.nodes.find((n) => n.id === 'b')?.unwatched, false);
});

test('topologie : un invité arrêté est en panne, sauf déclaré éteint', () => {
	const graph = {
		nodes: [
			{ id: 'a', kind: 'guest', name: 'A', guest: '105' },
			{ id: 'b', kind: 'proxy', name: 'B' }
		],
		links: [{ from: 'b', to: 'a', kind: 'https' }]
	};
	/** @param {string} status @param {string[]} [switchedOff] */
	const of = (status, switchedOff) =>
		buildGraph(graph, { guests: [{ id: '105', name: 'a', status }], switchedOff });

	assert.equal(of('stopped').nodes.find((n) => n.id === 'a')?.state, 'down');
	assert.equal(of('stopped').links[0].down, true);

	const off = of('stopped', ['a']);
	assert.equal(off.nodes.find((n) => n.id === 'a')?.state, 'off');
	assert.equal(off.nodes.find((n) => n.id === 'a')?.switchedOff, true);
	assert.equal(off.links[0].down, false);

	// Relancé, il redevient simplement en ligne.
	assert.equal(of('running', ['a']).nodes.find((n) => n.id === 'a')?.state, 'up');
	// Non surveillé et déclaré éteint : non surveillé l'emporte.
	const both = buildGraph(graph, {
		guests: [{ id: '105', name: 'a', status: 'stopped' }],
		switchedOff: ['a'],
		unwatched: ['a']
	});
	assert.equal(both.nodes.find((n) => n.id === 'a')?.state, 'unknown');
});

test('le ping classe les réponses sans se tromper sur une page de connexion', () => {
	assert.deepEqual(pingState(401, 12), { state: 'up', meta: '12 ms' });
	assert.deepEqual(pingState(302, 8), { state: 'up', meta: '8 ms' });
	assert.equal(pingState(503, 8).state, 'warn');
	assert.equal(pingState(null).state, 'off');
});

test('Proxmox : le nœud se mappe sans NaN, même sur une réponse incomplète', () => {
	const rrd = [{ netin: 1024, netout: 2048, memused: 1, memtotal: 2, iowait: 0.1 }];
	const node = mapNode(STATUS, rrd, 'pve-01');
	assert.equal(node.name, 'PVE-01');
	assert.equal(node.cpu, 14);
	assert.equal(node.ram, 48);
	assert.match(node.spec, /Proxmox VE 9\.1 · 6c\/12t · 31 Go/);
	assert.match(node.net, /1\.0 Ko\/s/);
	assert.ok(!JSON.stringify(mapNode({}, [], 'x')).includes('NaN'));
});

test('Proxmox : invités triés, modèles exclus, volumes inactifs retirés', () => {
	const { guests } = mapGuests(
		[
			{
				vmid: 102,
				type: 'lxc',
				name: 'b',
				status: 'running',
				cpu: 0.5,
				mem: GO,
				maxmem: 2 * GO,
				maxcpu: 2
			},
			{ vmid: 100, type: 'qemu', name: 'a', status: 'stopped' },
			{ vmid: 900, type: 'qemu', name: 'modele', template: 1 }
		],
		'https://pve'
	);
	assert.deepEqual(
		guests.map((g) => g.id),
		['100', '102']
	);
	assert.equal(guests[0].kind, 'VM');
	assert.equal(guests[1].memPct, 50);
	assert.ok(!JSON.stringify(guests).includes('NaN'));

	const storages = [
		{ storage: 'b', active: 1, total: 100, used: 90 },
		{ storage: 'a', active: 1, total: 100, used: 10 },
		{ storage: 'off', active: 0, total: 100, used: 10 }
	];
	assert.deepEqual(
		mapStorage(storages).volumes.map((s) => s.name),
		['a', 'b']
	);
	assert.deepEqual(
		mapStorage(storages, ['b']).volumes.map((s) => s.name),
		['b']
	);
	assert.equal(mapStorage(storages).volumes[1].color, 'var(--color-warn)');
	const traffic = mapTraffic(
		[{ cpu: 0.5, memused: 1, memtotal: 4, pressureiosome: 0.2, time: 1000 }],
		STATUS
	);
	assert.equal(traffic.times[0], 1000);
	assert.equal(mapGuests([{ vmid: 1, maxmem: 8 * GO }], 'x').guests[0].mem, '8 Go');
	assert.equal(traffic.cpu[0], 50);
	assert.equal(traffic.io[0], 0.2);
	assert.deepEqual(reduceSeries([1, 9, 2, null, null, 3], 3), [9, 2, 3]);
});

test("Proxmox : le token reste dans l'en-tête, jamais dans les données ni les erreurs", async () => {
	/** @type {Record<string, string>[]} */
	const seen = [];
	const client = createProxmox(
		{ url: 'https://pve', node: 'n', token: 'id!t=SECRET' },
		async (_, { headers = {} } = {}) => {
			seen.push(headers);
			return { status: 200, body: JSON.stringify({ data: STATUS }), ms: 1, headers: {} };
		}
	);
	assert.equal(seen.length, 0);
	await assert.rejects(
		createProxmox({ url: 'https://pve', node: 'n', token: 'id!t=SECRET' }, async () => ({
			status: 401,
			body: '',
			ms: 1,
			headers: {}
		})).storage(),
		(/** @type {any} */ error) =>
			/HTTP 401/.test(error.message) && !error.message.includes('SECRET')
	);
	const node = await client.traffic().catch(() => null);
	assert.ok(seen.every((h) => h.Authorization === 'PVEAPIToken=id!t=SECRET'));
	assert.ok(!JSON.stringify(node).includes('SECRET'));
});

test('les sondes donnent la température du processeur et du disque', () => {
	assert.deepEqual(parseTemperatures(METRICS), { cpu: 56, disk: 49.85, diskLabel: 'nvme temp' });
	assert.deepEqual(parseTemperatures(''), { cpu: null, disk: null, diskLabel: 'disque temp' });
});

test('le nœud affiche les températures si elles existent, sinon ses mesures de repli', () => {
	const hot = mapNode(STATUS, [], 'n', {
		cores: null,
		cache: null,
		cpu: 90,
		disk: 50,
		diskLabel: 'nvme temp',
		cpuHistory: [90],
		diskHistory: [50]
	});
	assert.deepEqual(
		hot.metrics.map((m) => m.label),
		['cpu temp', 'nvme temp', 'swap']
	);
	assert.equal(hot.metrics[0].value, '90 °C');
	assert.equal(hot.metrics[0].warn, true);
	const none = mapNode(STATUS, [], 'n');
	assert.deepEqual(
		none.metrics.map((m) => m.label),
		['swap', 'attente i/o', 'disque système']
	);
});

test("identifiants : seul le premier point d'exclamation sépare", () => {
	assert.deepEqual(splitLogin('moi!mot!de!passe'), { user: 'moi', password: 'mot!de!passe' });
	assert.deepEqual(splitLogin('moi'), { user: 'moi', password: '' });
});

test('une erreur de service ne cite jamais son adresse ni sa clé', async () => {
	const json = jsonClient(async () => ({ status: 401, body: '', ms: 1, headers: {} }));
	await assert.rejects(
		json('http://svc/api?apikey=SECRET', { label: 'Tautulli' }),
		(/** @type {any} */ error) => error.message === 'Tautulli a répondu HTTP 401'
	);
	const down = jsonClient(async () => {
		throw Object.assign(new Error('http://svc/api?apikey=SECRET'), { code: 'ECONNREFUSED' });
	});
	await assert.rejects(
		down('http://svc/api?apikey=SECRET', { label: 'Tautulli' }),
		(/** @type {any} */ error) => !error.message.includes('SECRET')
	);
});

test('compteurs : une source en panne affiche un tiret, une source absente disparaît', () => {
	const { items } = mapCounters({
		movies: [{ hasFile: true }, { hasFile: false }],
		moviesWanted: 15,
		series: undefined,
		requests: { total: 300, pending: 0 }
	});
	assert.deepEqual(
		items.map((i) => i.label),
		['films', 'séries', 'requêtes']
	);
	assert.equal(items[0].value, '1');
	assert.equal(items[1].value, '—');
	assert.match(items[2].sub, /0 en attente/);
	assert.ok(!JSON.stringify(items).includes('NaN'));
});

test('Plex : plusieurs flux sont tous gardés, sans valeur cassée', () => {
	const plex = mapPlex({
		stream_count_transcode: 1,
		sessions: [
			{
				session_key: 1,
				full_title: 'A',
				friendly_name: 'moi',
				progress_percent: '42',
				transcode_decision: 'transcode'
			},
			{ session_key: 2, full_title: 'B', progress_percent: 'x' }
		]
	});
	assert.equal(plex.streams.length, 2);
	assert.equal(plex.streams[0].progress, 42);
	assert.equal(plex.streams[1].progress, 0);
	assert.equal(plex.streams[1].decision, 'direct');
	assert.equal(mapPlex(undefined).streams.length, 0);
	assert.deepEqual(mapPlex(undefined).recent, []);
	const history = mapPlex(
		undefined,
		[{ title: 'À voir', when: '10 nov', source: 'radarr' }],
		[
			{ full_title: 'Film', friendly_name: 'moi', stopped: 1700000000 },
			{ title: 'Autre', user: 'toi', date: 1600000000 },
			{}
		]
	);
	assert.deepEqual(history.recent, [
		{ title: 'Film', user: 'moi', at: 1700000000, source: 'plex' },
		{ title: 'Autre', user: 'toi', at: 1600000000, source: 'plex' },
		{ title: '—', user: '—', at: null, source: 'plex' }
	]);
	assert.equal(history.upcoming[0].when, '10 nov');
});

test('calendrier : trié, sans le passé ni les dates invalides', () => {
	const now = new Date('2026-11-03T12:00:00');
	const { items } = mapCalendar(
		[
			{
				airDateUtc: '2026-11-10T20:00:00Z',
				series: { title: 'Série' },
				seasonNumber: 2,
				episodeNumber: 6
			},
			{
				airDateUtc: '2026-10-01T20:00:00Z',
				series: { title: 'Passé' },
				seasonNumber: 1,
				episodeNumber: 1
			}
		],
		[{ title: 'Film', digitalRelease: '2026-11-05T00:00:00Z' }, { title: 'Sans date' }],
		now
	);
	assert.deepEqual(
		items.map((i) => i.title),
		['Film', 'Série S02E06']
	);
	assert.equal(items[1].source, 'sonarr');
});

test('qBittorrent : seul un téléchargement bloqué depuis assez longtemps compte', () => {
	const now = 100 * 86400;
	const summary = mapTorrents(
		[
			{ name: 'vieux', state: 'stalledDL', last_activity: 10 * 86400 },
			{ name: 'récent', state: 'stalledDL', last_activity: 99 * 86400 },
			{ name: 'jamais', state: 'stalledDL', last_activity: 0, added_on: 1 },
			{ name: 'envoi', state: 'stalledUP', last_activity: 1 },
			{ name: 'actif', state: 'downloading' }
		],
		30,
		now
	);
	assert.deepEqual(summary.stuck, ['vieux', 'jamais']);
	assert.equal(summary.downloading, 1);
	assert.equal(summary.total, 5);
});

test('qBittorrent : le bilan lit les inachevés, la liste entière seulement pour le total', async () => {
	/** @type {string[]} */
	const paths = [];
	const library = [
		{ name: 'bloqué', state: 'stalledDL', last_activity: 1 },
		{ name: 'fini 1', state: 'stalledUP' },
		{ name: 'fini 2', state: 'uploading' }
	];
	const client = createQbittorrent(
		{ url: 'http://qbit.test', login: 'a!b' },
		/** @type {any} */ (
			async (/** @type {string} */ url) => {
				const path = url.replace('http://qbit.test', '');
				paths.push(path);
				if (path === '/api/v2/auth/login') {
					return { status: 200, body: 'Ok.', headers: { 'set-cookie': ['SID=x; path=/'] } };
				}
				const list = path.endsWith('filter=downloading') ? library.slice(0, 1) : library;
				return { status: 200, body: JSON.stringify(list), headers: {} };
			}
		)
	);
	const first = await client.summary(30);
	assert.deepEqual([first.total, first.stuck], [3, ['bloqué']]);
	await client.summary(30);
	const reads = paths.filter((path) => path.startsWith('/api/v2/torrents/info'));
	assert.deepEqual(reads, [
		'/api/v2/torrents/info?filter=downloading',
		'/api/v2/torrents/info',
		'/api/v2/torrents/info?filter=downloading'
	]);
});

test('réseau : routes du tunnel sans la règle finale, panne visible', () => {
	const ok = mapNetwork({
		tunnel: { status: 'healthy', connections: [1, 2, 3, 4] },
		tunnelConfig: { config: { ingress: Array(9) } },
		dns: { num_dns_queries: 200, num_blocked_filtering: 50, avg_processing_time: 0.029 },
		dnsStatus: { running: true, protection_enabled: true, version: 'v1' },
		hasTunnel: true,
		hasDns: true
	});
	assert.equal(ok.state, 'secure');
	assert.match(ok.checks[0].meta, /healthy · 8 routes/);
	assert.deepEqual(
		ok.stats.map((s) => s.value),
		['200', '25.0%', '29 ms']
	);
	const down = mapNetwork({ hasTunnel: true, hasDns: true });
	assert.equal(down.state, 'dégradé');
	assert.ok(!JSON.stringify(down).includes('NaN'));
});

test('tunnel : une API Cloudflare muette n’est pas un tunnel tombé', () => {
	/** @param {any} [tunnel] @param {boolean} [mute] */
	const read = (tunnel, mute = false) => {
		const { checks, state: card } = mapNetwork({ tunnel, hasTunnel: true, mute });
		return {
			card,
			alerts: buildAlerts({ checks }, { providers: {} }).map((a) => [a.id, a.severity]),
			state: stateOf('check:Tunnel Cloudflare', { checks })
		};
	};
	const healthy = { status: 'healthy', connections: [1] };
	const api = [['api:cloudflare', 'warning']];
	// Un silence passager : ni alerte, ni carte dégradée.
	assert.deepEqual(read(), { card: 'secure', alerts: [], state: 'unknown' });
	assert.deepEqual(read(healthy), { card: 'secure', alerts: [], state: 'up' });
	// Un silence qui dure, réponses isolées comprises.
	assert.deepEqual(read(undefined, true), { card: 'dégradé', alerts: api, state: 'unknown' });
	assert.deepEqual(read(healthy, true), { card: 'dégradé', alerts: api, state: 'up' });
	// Un tunnel vraiment tombé l'emporte sur le silence.
	for (const mute of [false, true]) {
		const down = read({ status: 'down', connections: [] }, mute);
		assert.deepEqual(
			down.alerts.map(([id]) => id),
			['check:Tunnel Cloudflare', 'check:Connexions du tunnel']
		);
		assert.deepEqual(down.alerts[0], ['check:Tunnel Cloudflare', 'critical']);
		assert.equal(down.state, 'down');
	}
});

test('caméras : dernier événement par caméra, filtre et événement récent', () => {
	const events = [{ camera: 'A', label: 'person', start_time: 1000, data: { score: 0.86 } }];
	const cams = mapCameras(['A', 'B'], events, { now: 1010 });
	assert.equal(cams.event, true);
	assert.match(cams.cams[0].caption, /person · 86 %/);
	assert.equal(cams.cams[1].caption, 'aucun événement récent');
	// L'heure part brute, en millisecondes : le navigateur l'écrit dans son fuseau, pas le conteneur.
	assert.equal(cams.cams[0].caption, 'person · 86 %');
	assert.equal(cams.cams[0].seen, 1_000_000);
	assert.equal(cams.cams[1].seen, undefined);
	assert.equal(mapCameras(['A', 'B'], events, { now: 2000 }).event, false);
	assert.deepEqual(
		mapCameras(['A', 'B'], [], { only: ['B'], now: 1 }).cams.map((c) => c.id),
		['B']
	);
	assert.equal(eventLabel({ label: 'car' }), 'car');
});

test('alertes : chaque règle se déclenche, et rien sans source', () => {
	assert.deepEqual(buildAlerts({}), []);
	const torrents = { stuck: ['A', 'B', 'C'], stalledDays: 30 };
	const alerts = buildAlerts(
		{
			services: [
				{ name: 'Plex', state: 'off', meta: 'hors ligne', href: 'p' },
				{ name: 'qBittorrent', state: 'up', meta: '1 ms', href: 'q' }
			],
			volumes: [
				{ name: 'nas', pct: 95, value: '19 / 20 To' },
				{ name: 'ok', pct: 10, value: '' }
			],
			metrics: [{ label: 'cpu temp', warn: true, value: '90 °C' }],
			checks: [{ name: 'AdGuard', ok: false, meta: 'injoignable' }],
			torrents
		},
		{ diskPercent: 90 }
	);
	assert.deepEqual(
		alerts.map((a) => a.title),
		[
			'Plex ne répond plus',
			'3 téléchargements bloqués depuis plus de 30 j',
			'Stockage nas à 95 %',
			'Nœud : alerte cpu temp',
			'AdGuard en défaut'
		]
	);
	assert.equal(alerts[1].href, 'q');
	assert.match(alerts[1].meta, /A, B…/);
});

test('une alerte liée à un service le marque, sans masquer une panne', () => {
	const stuck = stuckTorrentsAlert({ stuck: ['A'], stalledDays: 30 });
	assert.ok(stuck);
	const services = applyAlertsToServices(
		[
			{ name: 'qBittorrent', state: 'up', meta: '1 ms' },
			{ name: 'Plex', state: 'up', meta: '2 ms' }
		],
		[stuck]
	);
	assert.equal(services[0].state, 'warn');
	assert.equal(services[0].meta, '1 bloqué');
	assert.equal(services[1].state, 'up');
	const off = applyAlertsToServices([{ name: 'qBittorrent', state: 'off', meta: 'x' }], [stuck]);
	assert.equal(off[0].state, 'off');
	assert.equal(stuckTorrentsAlert({ stuck: [], stalledDays: 30 }), null);
});

test('une panne, une alerte : la tuile tombée réunit sa source, et l’inconnu n’alerte pas', () => {
	const pihole = {
		name: 'Pi-hole',
		source: 'pihole',
		reachable: false,
		version: null,
		running: false,
		protection: null,
		queries: null,
		blocked: null,
		latencyMs: null
	};
	const { checks } = mapNetwork({ hasTunnel: false, filters: [pihole] });
	const providers = { pihole: { severity: 'critical' } };

	// Tuile tombée : une seule ligne, à la gravité la plus haute.
	const one = buildAlerts(
		{
			services: [{ name: 'Pi-hole', state: 'off', meta: 'hors ligne', severity: 'warning' }],
			checks
		},
		{ providers }
	);
	assert.deepEqual(
		one.map((a) => [a.title, a.severity, a.meta]),
		[['Pi-hole ne répond plus', 'critical', 'hors ligne · API injoignable aussi']]
	);

	// Sans tuile : la source seule, sans la protection qu'on ne peut plus lire.
	assert.deepEqual(
		buildAlerts({ checks }).map((a) => a.title),
		['Pi-hole en défaut']
	);

	// Une source tombée rejoint sa tuile par sa mesure, quel que soit son nom.
	const merged = buildAlerts({
		services: [{ name: 'Hyperviseur', state: 'off', meta: 'hors ligne', metric: 'proxmox.guests' }],
		down: [{ id: 'proxmox', name: 'Proxmox' }]
	});
	assert.deepEqual(
		merged.map((a) => [a.title, a.severity]),
		[['Hyperviseur ne répond plus', 'critical']]
	);
	// Tuile en ligne : chaque panne garde sa ligne.
	assert.equal(
		buildAlerts({
			services: [{ name: 'Proxmox', state: 'up', meta: '1 ms' }],
			down: [{ id: 'proxmox', name: 'Proxmox' }]
		}).length,
		1
	);
});

test('une alerte rejoint sa tuile par la source : mesure, nom, puis bout de nom', () => {
	const stuck = stuckTorrentsAlert({ stuck: ['A'], stalledDays: 30 });
	assert.ok(stuck);
	const [torrents, other] = applyAlertsToServices(
		[
			{ name: 'Torrents', state: 'up', meta: '1 ms', metric: 'qbittorrent.torrents' },
			{ name: 'qBit', state: 'up', meta: '1 ms' }
		],
		[stuck]
	);
	assert.equal(torrents.state, 'warn');
	assert.equal(other.state, 'up');
	assert.equal(applyAlertsToServices([{ name: 'qBit', state: 'up' }], [stuck])[0].state, 'warn');
	assert.equal(tileOf([{ name: 'Proxmox 2' }, { name: 'Proxmox' }], 'proxmox')?.name, 'Proxmox');
	assert.equal(tileOf([{ name: 'Plex' }], 'pihole'), null);
	// Par un bout du nom, seulement s'il n'y a qu'une tuile pour répondre.
	assert.equal(tileOf([{ name: 'qBit' }], 'qbittorrent')?.name, 'qBit');
	assert.equal(tileOf([{ name: 'qBit' }, { name: 'qBittorrent VPN' }], 'qbittorrent'), null);
	assert.equal(
		tileOf(
			[{ name: 'qBit' }, { name: 'qBittorrent VPN', metric: 'qbittorrent.torrents' }],
			'qbittorrent'
		)?.name,
		'qBittorrent VPN'
	);
});

test("journal : seuls les changements s'écrivent, avec un bilan périodique", () => {
	const start = 1000000;
	const first = diffEvents(
		null,
		{
			services: [{ name: 'Plex', state: 'up', meta: '1 ms' }],
			detections: [{ camera: 'A', label: 'person', start_time: 5 }],
			streams: []
		},
		start
	);
	assert.ok(first.lines.some((l) => l.text.includes('1 service en ligne sur 1')));
	assert.ok(first.lines.some((l) => l.text.includes('[frigate] person · A')));

	const calm = diffEvents(
		first.snapshot,
		{ ...first.snapshot, summaryAt: undefined },
		start + 1000
	);
	assert.deepEqual(calm.lines, []);

	const down = diffEvents(
		calm.snapshot,
		{
			services: [{ name: 'Plex', state: 'off', meta: 'hors ligne' }],
			detections: [
				{ camera: 'A', label: 'car', start_time: 9 },
				{ camera: 'A', label: 'person', start_time: 5 }
			],
			streams: [{ id: '1', title: 'Film', user: 'moi' }]
		},
		start + 2000
	);
	assert.deepEqual(
		down.lines.map((l) => l.text),
		['[ping] Plex ne répond plus', '[frigate] car · A', '[plex] moi regarde Film']
	);
	assert.equal(down.lines[0].kind, 'alert');

	const later = diffEvents(
		down.snapshot,
		{ ...down.snapshot, summaryAt: undefined },
		start + 6 * 60000
	);
	assert.ok(later.lines.some((l) => l.text.startsWith('[ping] 0 service ')));
	assert.ok(tickerItems(later.snapshot).includes('lecture · 1 flux'));
	assert.deepEqual(tickerItems(null), []);
});

test('sorties : rangées par jour, animés distingués, hors période ignorées', () => {
	const now = new Date('2026-11-03T12:00:00');
	const { days, today, entries } = mapReleases(
		[
			{
				airDateUtc: '2026-11-03T18:00:00',
				series: { title: 'Série', seriesType: 'standard' },
				seasonNumber: 1,
				episodeNumber: 2,
				hasFile: true
			},
			{
				airDateUtc: '2026-11-05T18:00:00',
				series: { title: 'Animé', seriesType: 'anime' },
				seasonNumber: 1,
				episodeNumber: 3
			},
			{
				airDateUtc: '2027-01-05T18:00:00',
				series: { title: 'Loin' },
				seasonNumber: 1,
				episodeNumber: 1
			}
		],
		[{ title: 'Film', inCinemas: '2026-11-05T12:00:00' }, { title: 'Sans date' }],
		{ now }
	);
	assert.equal(days.length, 14);
	assert.equal(days[0].today, true);
	assert.deepEqual(days[0].items, [{ title: 'Série S01E02', kind: 'series', ready: true }]);
	assert.deepEqual(
		days[2].items.map((i) => i.kind),
		['anime', 'movie']
	);
	assert.equal(days.flatMap((d) => d.items).length, 3);
	// La vue mois : chaque sortie datée, triée, même hors des 14 jours ; aujourd'hui côté serveur.
	assert.equal(today, '2026-11-03');
	assert.deepEqual(
		entries.map((e) => [e.day, e.title]),
		[
			['2026-11-03', 'Série S01E02'],
			['2026-11-05', 'Film'],
			['2026-11-05', 'Animé S01E03'],
			['2027-01-05', 'Loin S01E01']
		]
	);
});

test('sorties : un mois en semaines entières, du lundi au dimanche', () => {
	// Novembre 2026 commence un dimanche : six semaines, du lundi 26 octobre au dimanche 6 décembre.
	const days = monthDays(2026, 10);
	assert.equal(days.length, 42);
	assert.deepEqual([days[0].key, days.at(-1)?.key], ['2026-10-26', '2026-12-06']);
	assert.equal(days.filter((d) => d.inMonth).length, 30);
	assert.equal(days[6].weekend, true);
	// Février 2027 commence un lundi : quatre semaines pile.
	assert.equal(monthDays(2027, 1).length, 28);
});

test('durée du trafic : 12 h garde la fin de la journée, et la valeur est validée', () => {
	const points = Array.from({ length: 5 }, (_, i) => ({ time: i * 21600, cpu: 0.1 }));
	assert.equal(mapTraffic(points, STATUS, '24h').cpu.length, 5);
	const half = mapTraffic(points, STATUS, '12h');
	assert.equal(half.cpu.length, 3);
	assert.equal(half.range, '12h');
	// La carte nomme la machine dont elle trace la charge.
	assert.equal(mapTraffic(points, STATUS, '24h', 'pve-dell').name, 'PVE-DELL');
	assert.equal(parseAppearance(new URLSearchParams('trafficRange=1y')).trafficRange, '1y');
	assert.equal(parseAppearance(new URLSearchParams('trafficRange=2j')).trafficRange, '24h');
});

test('services : la mesure choisie précède la latence, sans cacher une panne', () => {
	const services = applyMetrics(
		[
			{ name: 'A', state: 'up', meta: '5 ms', metric: 'x' },
			{ name: 'B', state: 'off', meta: 'hors ligne', metric: 'x' },
			{ name: 'C', state: 'up', meta: '6 ms', metric: 'absente' },
			{ name: 'D', state: 'up', meta: '7 ms' }
		],
		{ x: '15 wanted' }
	);
	assert.deepEqual(
		services.map((s) => s.meta),
		['15 wanted · 5 ms', 'hors ligne', '6 ms', '7 ms']
	);
	assert.ok(services.every((s) => !('metric' in s)));
	assert.equal(mapCounters({ moviesWanted: 15 }).metrics['radarr.wanted'], '15 wanted');
});

test("conteneurs : une panne est signalée, un arrêt demandé ne l'est pas", () => {
	assert.equal(containerProblem({ State: 'running', Status: 'Up 2 days (healthy)' }), null);
	assert.equal(
		containerProblem({ State: 'running', Status: 'Up 2 days (unhealthy)' }),
		'unhealthy'
	);
	assert.equal(containerProblem({ State: 'exited', Status: 'Exited (0) 3 days ago' }), null);
	assert.equal(containerProblem({ State: 'exited', Status: 'Exited (143) 3 days ago' }), null);
	assert.equal(
		containerProblem({ State: 'exited', Status: 'Exited (1) 3 days ago' }),
		'arrêté, code 1'
	);
	assert.equal(containerProblem({ State: 'restarting' }), 'redémarre en boucle');

	const docker = mapContainers(
		[
			{ Names: ['/web'], State: 'running', Status: 'Up' },
			{ Names: ['/job'], State: 'exited', Status: 'Exited (1) now' },
			{ Names: ['/voulu'], State: 'exited', Status: 'Exited (2) now' }
		],
		['voulu']
	);
	assert.equal(docker.total, 3);
	assert.equal(docker.running, 1);
	assert.deepEqual(docker.failing, [{ name: 'job', reason: 'arrêté, code 1' }]);

	const alert = containersAlert(docker);
	assert.equal(alert?.title, '1 conteneur en panne');
	assert.equal(containersAlert({ failing: [] }), null);
	assert.equal(containersAlert(null), null);
	const services = applyAlertsToServices(
		[{ name: 'Portainer', state: 'up', meta: '1 ms' }],
		alert ? [alert] : []
	);
	assert.equal(services[0].state, 'warn');
	assert.ok(buildAlerts({ containers: docker }).some((a) => a.title === '1 conteneur en panne'));
});

test("journal : un conteneur qui tombe puis repart s'écrit une fois chacun", () => {
	const base = { summaryAt: 1 };
	const fail = { failing: [{ name: 'web', reason: 'mort' }], running: 0, total: 1 };
	const ok = { failing: [], running: 1, total: 1 };
	const down = diffEvents({ ...base, containers: ok }, { containers: fail }, 2);
	assert.deepEqual(down.lines, [{ kind: 'alert', text: '[portainer] web : mort' }]);
	assert.deepEqual(diffEvents(down.snapshot, { containers: fail }, 3).lines, []);
	const up = diffEvents(down.snapshot, { containers: ok }, 4);
	assert.deepEqual(up.lines, [{ kind: 'ok', text: '[portainer] web est de nouveau opérationnel' }]);
});

test('Plex : une affiche est annoncée seulement si la session en a une', () => {
	const { streams } = mapPlex({
		sessions: [
			{ session_key: 1, grandparent_thumb: '/library/metadata/1/thumb/2' },
			{ session_key: 2, thumb: '/library/metadata/2/thumb/3' },
			{ session_key: 3 }
		]
	});
	assert.deepEqual(
		streams.map((/** @type {any} */ s) => s.poster),
		[true, true, false]
	);
	assert.ok(!JSON.stringify(streams).includes('/library'));
});

test('gravité : défauts par source, tag de la config prioritaire, info jamais en alerte', () => {
	assert.equal(severityOf('proxmox'), 'critical');
	assert.equal(severityOf('qbittorrent'), 'warning');
	assert.equal(severityOf('proxmox', { proxmox: { severity: 'info' } }), 'info');
	assert.equal(severityOf('inconnue'), 'warning');

	const alerts = buildAlerts(
		{
			down: [{ id: 'proxmox', name: 'Proxmox' }],
			services: [
				{ name: 'Coffre', state: 'off', meta: 'hors ligne', severity: 'critical' },
				{ name: 'Jeu', state: 'off', meta: 'hors ligne', severity: 'info' },
				{ name: 'Lent', state: 'warn', meta: 'HTTP 503', severity: 'critical' }
			],
			checks: [{ name: 'Tunnel', source: 'cloudflare', ok: false, meta: 'down' }],
			volumes: [{ name: 'nas', pct: 98, value: '' }]
		},
		{ providers: {} }
	);
	/** @param {string} id */
	const level = (id) => alerts.find((a) => a.id === id)?.severity;
	assert.equal(level('source:proxmox'), 'critical');
	assert.equal(level('service:Coffre'), 'critical');
	assert.equal(level('service:Jeu'), undefined);
	assert.equal(level('service:Lent'), 'warning');
	assert.equal(level('check:Tunnel'), 'critical');
	assert.equal(level('disk:nas'), 'critical');
});

test('suivi des alertes : confirmation, vu, puis réarmement si la situation change', () => {
	let clock = 0;
	const tracker = createAlertTracker(() => clock);
	/** @param {string} title @param {boolean} [flappy] */
	const alert = (title, flappy = true) => ({
		id: 'x',
		title,
		meta: '',
		severity: /** @type {const} */ ('critical'),
		flappy
	});

	// Une panne fugace n'apparaît pas tout de suite, une alerte stable si.
	assert.equal(tracker.update([alert('Panne')]).length, 0);
	clock = 25000;
	const [confirmed] = tracker.update([alert('Panne')]);
	assert.equal(confirmed.ageMs, 25000);
	assert.equal(confirmed.seen, false);
	assert.ok(!('flappy' in confirmed));
	assert.equal(createAlertTracker(() => 0).update([alert('Stable', false)]).length, 1);

	// Vu : il tient tant que rien ne change, et une alerte inconnue est refusée.
	assert.equal(tracker.see('x'), true);
	assert.equal(tracker.see('autre'), false);
	assert.equal(tracker.update([alert('Panne')])[0].seen, true);
	assert.equal(tracker.update([alert('Panne aggravée')])[0].seen, false);

	// Résolue puis revenue : tout recommence.
	tracker.see('x');
	tracker.update([]);
	assert.equal(tracker.update([alert('Panne aggravée')]).length, 0);

	const order = createAlertTracker(() => 0).update([
		{ id: 'a', title: 'a', meta: '', severity: 'warning' },
		{ id: 'c', title: 'c', meta: '', severity: 'critical' }
	]);
	assert.deepEqual(
		order.map((a) => a.id),
		['c', 'a']
	);

	// Une alerte de service déjà vue qui se replie dans un incident parent garde son état « vu ».
	let foldClock = 0;
	const foldTracker = createAlertTracker(() => foldClock);
	const svcAlert = {
		id: 'service:Web',
		title: 'Web hors ligne',
		meta: '',
		severity: /** @type {const} */ ('critical')
	};
	foldTracker.update([svcAlert]);
	foldClock = 25_000;
	foldTracker.update([svcAlert]);
	assert.equal(foldTracker.see('service:Web'), true);
	const folded = foldTracker.update([
		{
			id: 'incident:docker-web',
			title: 'docker-web tombé, 1 service touché',
			meta: 'Web',
			severity: /** @type {const} */ ('critical'),
			flappy: true,
			foldedIds: ['service:Web']
		}
	]);
	assert.equal(folded.length, 1);
	assert.equal(folded[0].seen, true);
});

test('topologie : un état vient de sa source, une source muette reste inconnue', () => {
	const state = {
		services: [
			{ name: 'Web', state: 'up' },
			{ name: 'Lent', state: 'warn' },
			{ name: 'Mort', state: 'off' }
		],
		checks: [{ name: 'Tunnel', ok: false }],
		guests: [{ id: '105', status: 'stopped' }]
	};
	assert.equal(stateOf('service:Web', state), 'up');
	assert.equal(stateOf('service:Lent', state), 'up');
	assert.equal(stateOf('service:Mort', state), 'down');
	assert.equal(stateOf('check:Tunnel', state), 'down');
	assert.equal(stateOf('guest:105', state), 'down');
	assert.equal(stateOf('guest:999', state), 'unknown');
	assert.equal(stateOf('service:Web', {}), 'unknown');
	assert.equal(stateOf(undefined, state), 'unknown');
});

test('graphe : invités, mesures et pannes lus par API, sans rien inventer', () => {
	const graph = {
		nodes: [
			{ id: 'home', kind: 'clients', name: 'MAISON' },
			{ id: 'proxy', kind: 'proxy', name: 'CADDY', guest: '105' },
			{
				id: 'nas',
				kind: 'nas',
				name: 'NAS',
				ip: '10.0.0.2',
				status: 'service:NAS',
				volume: 'tank'
			},
			{ id: 'tun', kind: 'tunnel', name: 'TUN', status: 'check:T', metric: 'cf' }
		],
		links: [
			{ from: 'home', to: 'proxy', kind: 'https', metric: 'caddy.total' },
			{ from: 'proxy', to: '100', kind: 'https', metric: 'caddy.target' },
			{ from: 'proxy', to: '101', kind: 'https' },
			{ from: 'tun', to: '105', kind: 'tunnel', label: '2 routes' },
			{ from: 'host', to: 'nas', kind: 'storage' },
			{ from: 'tun', to: '999', kind: 'tunnel' }
		]
	};
	const state = {
		hasHost: true,
		hostName: 'PVE',
		hostIp: '10.0.0.1',
		node: { name: 'PVE', cpu: 9, ram: 60 },
		guests: [
			{ id: '100', kind: 'VM', name: 'a', status: 'running', cpu: 2, memPct: 50 },
			{ id: '101', kind: 'LXC', name: 'b', status: 'stopped', cpu: 0, memPct: 0 },
			{ id: '105', kind: 'LXC', name: 'caddy', status: 'running', cpu: 1, memPct: 9 }
		],
		checks: [{ name: 'T', ok: true }],
		metrics: { cf: '8 routes' },
		services: [{ name: 'NAS', state: 'off' }],
		volumes: [{ name: 'tank', pct: 66, value: '13 To / 20 To' }],
		addresses: { 100: '10.0.0.21', 105: '10.0.0.26' },
		guestRates: { 100: 2048 },
		measures: { 'caddy.total': 5000, 'caddy.host.web.test': 3000 },
		hosted: [
			{ name: 'Web', host: 'web.test', ip: '10.0.0.21', severity: 'critical' },
			{ name: 'Autre', host: 'autre.test', ip: '10.0.0.21' }
		]
	};
	const result = buildGraph(graph, state);
	/** @param {string} id */
	const node = (id) => result.nodes.find((/** @type {any} */ n) => n.id === id);

	// L'invité représenté par un nœud n'apparaît qu'une fois, et le lien par numéro le retrouve.
	assert.equal(result.nodes.filter((n) => n.guest === '105').length, 1);
	assert.equal(result.links.find((l) => l.from === 'tun')?.to, 'proxy');
	assert.equal(node('proxy')?.ip, '10.0.0.26');
	assert.equal(node('100')?.name, 'a');
	assert.equal(node('100')?.total, 'total 2.0 Ko/s');
	assert.equal(node('100')?.services, 2);
	assert.equal(node('100')?.impact, 'critical');
	assert.equal(node('nas')?.state, 'down');
	assert.equal(node('nas')?.full, 66);
	assert.equal(node('tun')?.sub, '8 routes');
	assert.equal(node('host')?.name, 'PVE');
	// Le proxy et l'hôte portent ce qui tombe avec eux.
	assert.equal(node('proxy')?.services, 2);
	assert.equal(node('host')?.impact, 'critical');

	// Un lien sans mesure n'a pas de chiffre ; un invité inconnu n'a pas de lien.
	assert.equal(result.links.length, 5);
	const [total, target, plain] = result.links;
	assert.equal(total.rate, 5000);
	assert.equal(target.rate, 3000);
	assert.equal(plain.rate, null);
	assert.equal(plain.text, '');
	assert.equal(plain.down, true);
	assert.deepEqual(result.lenses, ['acces', 'stockage', 'tout']);

	// Proxmox muet : le graphe garde ses nœuds, sans état inventé ni lien vers des inconnus.
	const silent = buildGraph(graph, { hasHost: true, hostName: 'PVE' });
	assert.equal(
		silent.links.some((l) => l.to === '100'),
		false
	);
	assert.equal(silent.nodes.find((n) => n.id === 'host')?.name, 'PVE');
	assert.equal(silent.nodes.find((n) => n.id === 'host')?.state, 'unknown');
	assert.equal(silent.nodes.find((n) => n.id === 'nas')?.state, 'unknown');
	// Caddy pas encore mesuré : aucun chiffre sur le lien vers sa cible.
	const noMeasure = buildGraph(graph, { ...state, measures: {} });
	assert.equal(noMeasure.links[1].rate, null);
});

test('graphe : un second Proxmox a son hôte, ses invités préfixés et ses montages', () => {
	const joined = joinGuests(
		[
			{ source: 'pve', guests: [{ id: '100', name: 'web' }], addresses: { 100: '192.0.2.21' } },
			{ source: 'pve-b', guests: [{ id: '100', name: 'dns' }], addresses: { 100: '192.0.2.31' } }
		],
		'pve'
	);
	const found = discoverGraph({
		hasHost: true,
		hostIp: '192.0.2.1',
		guests: joined.guests,
		addresses: joined.addresses,
		hosts: [{ id: 'pve-b/host', ip: '192.0.2.30' }],
		storages: [
			{ name: 'a', type: 'nfs', server: '192.0.2.2' },
			{ name: 'b', type: 'smb', server: '192.0.2.2', host: 'pve-b/host' }
		],
		caddy: { ip: '192.0.2.21', upstreams: ['192.0.2.31:53', '192.0.2.30:8006'] }
	});
	const pairs = found.links.map((link) => `${link.from}>${link.to} ${link.label ?? ''}`.trim());
	// Deux invités 100, chacun le sien ; le second hôte monte le NAS par son propre lien.
	assert.ok(pairs.includes('host>nas NFS'));
	assert.ok(pairs.includes('pve-b/host>nas SMB'));
	assert.ok(pairs.includes('proxy>pve-b/100'));
	assert.ok(pairs.includes('proxy>pve-b/host'));

	const graph = buildGraph(
		{ nodes: [], links: [] },
		{
			hasHost: true,
			guests: [
				{ id: '100', name: 'web', kind: 'lxc', status: 'running', cpu: 1, memPct: 10 },
				{ id: 'pve-b/100', name: 'dns', kind: 'lxc', status: 'stopped', cpu: 0, memPct: 0 }
			],
			addresses: { 100: '192.0.2.21', 'pve-b/100': '192.0.2.31' },
			node: { name: 'pve-a', cpu: 5, ram: 40 },
			hosts: [{ id: 'pve-b/host', ip: '192.0.2.30', node: { name: 'pve-b', cpu: 7, ram: 20 } }],
			hosted: [{ name: 'DNS', ip: '192.0.2.31' }]
		}
	);
	const byId = new Map(graph.nodes.map((node) => [node.id, node]));
	const second = byId.get('pve-b/host');
	assert.equal(second?.name, 'pve-b');
	assert.equal(second?.cpu, 7);
	assert.equal(second?.ip, '192.0.2.30');
	// Ce qui tombe avec un hôte : ses seuls invités.
	assert.equal(second?.services, 1);
	assert.equal(byId.get('host')?.services, 0);
	assert.equal(byId.get('pve-b/100')?.state, 'down');
	assert.match(String(byId.get('pve-b/100')?.role), /lxc 100$/);
});

test('graphe : détection depuis les sources configurées', () => {
	const found = discoverGraph({
		hasHost: true,
		hostIp: '10.0.0.1',
		guests: [
			{ id: '100', name: 'web' },
			{ id: '103', name: 'mqtt' },
			{ id: '105', name: 'caddy' }
		],
		addresses: { 100: '10.0.0.21', 103: '10.0.0.23', 105: '10.0.0.26' },
		gateway: '10.0.0.254',
		storages: [
			{ name: 'a', type: 'nfs', server: '10.0.0.2' },
			{ name: 'b', type: 'nfs', server: '10.0.0.2' }
		],
		tunnel: {
			name: 'CF',
			services: ['http://10.0.0.21:80', 'http://10.0.0.21:81', 'http_status:404']
		},
		caddy: {
			ip: '10.0.0.26',
			upstreams: ['10.0.0.21:80', '10.0.0.2:80', '10.0.0.26:9180', '8.8.8.8:1']
		},
		adguardIp: '10.0.0.25',
		vpn: {
			ip: '10.0.0.21',
			tunnels: [
				{ name: 'gluetun', clients: ['qbittorrent', 'prowlarr'] },
				{ name: 'Gluetun-B', clients: [] }
			]
		},
		cameras: { ip: '10.0.0.21', count: 2 },
		hosted: [{ name: 'Unraid', ip: '10.0.0.2' }]
	});
	/** @param {string} id */
	const byId = (id) => found.nodes.find((n) => n.id === id);
	/**
	 * @param {string} from
	 * @param {string} to
	 */
	const link = (from, to) => found.links.find((l) => l.from === from && l.to === to);
	assert.equal(byId('router')?.ip, '10.0.0.254');
	assert.equal(byId('nas')?.status, 'service:Unraid');
	assert.equal(byId('proxy')?.guest, '105');
	assert.equal(byId('mqtt')?.kind, 'broker');
	assert.equal(link('host', 'nas')?.label, 'NFS ×2');
	assert.equal(link('tunnel', '100')?.label, '2 routes');
	assert.equal(link('proxy', '100')?.metric, 'caddy.target');
	assert.ok(link('proxy', 'nas'));
	assert.equal(
		found.links.some((l) => l.from === 'proxy' && l.to === '105'),
		false
	);
	// Le DNS est hors du chemin : rien ne passe de lui vers le proxy.
	assert.equal(link('home', 'dns')?.kind, 'dns');
	assert.equal(link('dns', 'proxy'), undefined);
	// Un nœud et ses quatre liens par tunnel : le nouveau tunnel est proposé, mesures comprises.
	assert.equal(byId('vpn-gluetun')?.name, 'GLUETUN');
	assert.equal(byId('vpn-gluetun')?.metric, 'docker.gluetun.clients');
	assert.equal(link('100', 'vpn-gluetun')?.metric, 'docker.gluetun.up');
	assert.equal(link('vpn-gluetun', 'internet')?.metric, 'docker.gluetun.up');
	assert.equal(link('vpn-gluetun', '100')?.metric, 'docker.gluetun.down');
	assert.deepEqual(link('vpn-gluetun', '100')?.views, ['entrant']);
	assert.equal(link('internet', 'vpn-gluetun')?.metric, 'docker.gluetun.down');
	assert.deepEqual(link('internet', 'vpn-gluetun')?.views, ['entrant']);
	assert.equal(link('internet', 'vpn-gluetun-b')?.metric, 'docker.Gluetun-B.down');
	assert.ok(link('cams', '100'));

	// Sans aucune source : pas de nœud inventé.
	assert.deepEqual(discoverGraph({}), { nodes: [], links: [] });
});

test("graphe : la détection n'ajoute que ce que la config n'a pas", () => {
	const declared = {
		nodes: [
			{ id: 'net', kind: 'internet', name: 'NET' },
			{ id: 'caddy', kind: 'proxy', name: 'C', guest: '105' }
		],
		links: [{ from: 'caddy', to: '100', kind: 'https' }]
	};
	const found = {
		nodes: [
			{ id: 'internet', kind: 'internet', name: 'INTERNET' },
			{ id: 'proxy', kind: 'proxy', name: 'CADDY', guest: '105' },
			{ id: 'vpn', kind: 'vpn', name: 'VPN' }
		],
		links: [
			{ from: 'proxy', to: '100', kind: 'https' },
			{ from: 'proxy', to: '101', kind: 'https' },
			{ from: 'vpn', to: 'internet', kind: 'vpn' }
		]
	};
	const diff = diffGraph(declared, found);
	assert.deepEqual(
		diff.nodes.map((n) => n.id),
		['vpn']
	);
	assert.deepEqual(
		diff.links.map((l) => `${l.from}>${l.to}`),
		['caddy>101', 'vpn>net']
	);
});

test('graphe : adresse retenue parmi les interfaces', () => {
	assert.equal(pickAddress(['172.17.0.1/16', '10.0.0.5/24'], '10.0.0.1'), '10.0.0.5');
	assert.equal(
		pickAddress(['127.0.0.1', 'fe80::1', '169.254.1.1', '172.17.0.1'], '10.0.0.1'),
		'172.17.0.1'
	);
	assert.equal(pickAddress([], '10.0.0.1'), '');
	assert.equal(ipOfUrl('http://10.0.0.5:9180/metrics'), '10.0.0.5');
	assert.equal(ipOfUrl('https://exemple.test'), '');
	assert.equal(ipOfUrl('http_status:404'), '');
});

test('caddy : octets par site, sans les relevés ni sans per_host', () => {
	const text = [
		'# TYPE caddy_http_response_size_bytes histogram',
		'caddy_http_response_size_bytes_sum{code="200",host="a.test",method="GET",server="srv0"} 100',
		'caddy_http_response_size_bytes_sum{code="404",host="a.test",method="GET",server="srv0"} 50',
		'caddy_http_request_size_bytes_sum{code="200",host="a.test",method="GET",server="srv0"} 10',
		'caddy_http_response_size_bytes_sum{code="200",host="_other",method="GET",server="srv1"} 9000',
		'caddy_http_response_size_bytes_count{code="200",host="a.test",method="GET",server="srv0"} 3',
		'caddy_reverse_proxy_upstreams_healthy{upstream="10.0.0.5:80"} 1',
		'go_goroutines 12'
	].join('\n');
	assert.deepEqual(parseCaddyMetrics(text), {
		hosts: { 'a.test': 160 },
		requests: { 'a.test': 10 },
		total: 160,
		requestTotal: 10,
		upstreams: ['10.0.0.5:80']
	});
	const noPerHost = parseCaddyMetrics('caddy_http_response_size_bytes_sum{code="200"} 100');
	assert.equal(noPerHost.total, null);
	// per_host actif, mais aucune requête encore : une mesure à zéro, pas une absence de mesure.
	const idle = parseCaddyMetrics('caddy_http_requests_total{host="_other",server="s"} 1');
	assert.equal(idle.total, 0);
});

test('débits : deux relevés font une mesure, un redémarrage ne fait pas de pic', () => {
	let now = 0;
	const rate = createRates(() => now);
	assert.equal(rate('a', 100), null);
	now = 10000;
	assert.equal(rate('a', 1100), 100);
	// Trop tôt : la dernière valeur reste valable.
	now = 10500;
	assert.equal(rate('a', 9000), 100);
	now = 20000;
	assert.equal(rate('a', 50), null);
	now = 30000;
	assert.equal(rate('a', 150), 10);
	assert.equal(rate('b', null), null);
	assert.equal(rate('b', undefined), null);
});

test("alertes : ce qui se dégrade est marqué, ce qui est tombé ne l'est pas", () => {
	const alerts = buildAlerts({
		services: [
			{ name: 'Mort', state: 'off', meta: '' },
			{ name: 'Lent', state: 'warn', meta: '' }
		],
		volumes: [
			{ name: 'plein', pct: 92, value: '' },
			{ name: 'sature', pct: 99, value: '' }
		],
		metrics: [{ label: 'temp', warn: true, value: '90 °C' }],
		down: [{ id: 'proxmox', name: 'Proxmox' }]
	});
	/** @param {string} id */
	const warn = (id) => Boolean(alerts.find((a) => a.id === id)?.warn);
	assert.equal(warn('service:Lent'), true);
	assert.equal(warn('disk:plein'), true);
	assert.equal(warn('metric:temp'), true);
	assert.equal(warn('service:Mort'), false);
	assert.equal(warn('disk:sature'), false);
	assert.equal(warn('source:proxmox'), false);
});

test('le résultat d\u2019un test ne renvoie jamais le corps de la réponse', () => {
	assert.deepEqual(readProbe('sonarr', { status: 200, body: 'secret', ms: 12 }), {
		ok: true,
		message: 'connecté en 12 ms'
	});
	assert.equal(
		readProbe('sonarr', { status: 401, body: 'secret', ms: 1 }).message,
		'identifiants refusés'
	);
	assert.equal(readProbe('sonarr', { status: 500, body: 'secret', ms: 1 }).message, 'réponse 500');
	assert.equal(
		readProbe('sonarr', {
			status: 301,
			body: '',
			ms: 1,
			headers: { location: 'https://sonarr.example.org/web?apikey=secret' }
		}).message,
		'redirection (301) vers https://sonarr.example.org/web'
	);
	assert.equal(readProbe('qbittorrent', { status: 200, body: 'Fails.', ms: 1 }).ok, false);
	assert.equal(readProbe('qbittorrent', { status: 200, body: 'Ok.', ms: 1 }).ok, true);
	assert.equal(readProbe('qbittorrent', { status: 200, body: '', ms: 1 }).ok, false);
	// Depuis la 5.2 : 204 sans corps, et 401 pour un mauvais mot de passe.
	assert.equal(readProbe('qbittorrent', { status: 204, body: '', ms: 1 }).ok, true);
	assert.equal(readProbe('qbittorrent', { status: 401, body: '', ms: 1 }).ok, false);
	assert.equal(readProbeError({ code: 'ECONNREFUSED' }), 'connexion refusée');
	assert.equal(readProbeError({ code: 'DEPTH_ZERO_SELF_SIGNED_CERT' }), 'certificat refusé');
	assert.equal(readProbeError({ code: 'ETIMEDOUT' }), 'pas de réponse à temps');
	assert.equal(readProbeError(new Error('http://secret.example refuse')), 'connexion impossible');
});

test('Jellyfin : flux en cours et derniers vus dans la forme commune', () => {
	assert.deepEqual(jellyfinHeaders('ab"c'), { Authorization: 'MediaBrowser Token="abc"' });
	const sessions = [
		{ Id: 'idle', UserName: 'bob' },
		{
			Id: 's1',
			UserName: 'alice',
			DeviceName: 'Salon',
			NowPlayingItem: {
				Type: 'Episode',
				Name: 'Pilote',
				SeriesName: 'Série',
				SeriesId: 'serie',
				SeriesPrimaryImageTag: 'tag',
				RunTimeTicks: 1000
			},
			PlayState: { PositionTicks: 250, IsPaused: true, PlayMethod: 'Transcode' }
		}
	];
	assert.deepEqual(mapJellyfinSessions(sessions, 'jellyfin'), [
		{
			id: 'jellyfin:jellyfin:s1',
			title: 'Série : Pilote',
			user: 'alice',
			state: 'paused',
			progress: 25,
			decision: 'transcode',
			player: 'Salon',
			poster: true,
			source: 'jellyfin'
		}
	]);
	// Sans durée connue, pas de NaN.
	const [noLength] = mapJellyfinSessions(
		[{ Id: 'x', NowPlayingItem: { Type: 'Movie', Name: 'Film' }, PlayState: {} }],
		'jf'
	);
	assert.equal(noLength.progress, 0);
	assert.equal(noLength.decision, 'direct');
	assert.equal(jellyfinTitle(undefined), '—');
	assert.equal(
		jellyfinTitle({
			Type: 'Episode',
			SeriesName: 'Série',
			Name: 'Pilote',
			ParentIndexNumber: 1,
			IndexNumber: 3
		}),
		'Série : Pilote S01E03'
	);
	assert.equal(
		jellyfinTitle({ Type: 'Episode', SeriesName: 'Série', Name: 'Spécial' }),
		'Série : Spécial'
	);
	// Tautulli : l'épisode porte son nom et son code, en lecture comme dans les derniers flux.
	const episode = {
		media_type: 'episode',
		grandparent_title: 'Série',
		title: 'Pilote',
		parent_media_index: '3',
		media_index: '12',
		full_title: 'Série - Pilote'
	};
	const tautulli = mapPlex({ sessions: [episode] }, [], [{ ...episode, stopped: 1 }]);
	assert.equal(tautulli.streams[0].title, 'Série : Pilote S03E12');
	assert.equal(tautulli.recent[0].title, 'Série : Pilote S03E12');

	const recent = mapJellyfinHistory(
		[
			{ Type: 'SessionStarted', ItemId: 'zz', UserId: 'u1', Date: '2026-11-07T10:00:00Z' },
			{ Type: 'VideoPlaybackStopped', ItemId: 'm1', UserId: 'u1', Date: '2026-11-07T09:00:00Z' }
		],
		{ m1: { Type: 'Movie', Name: 'Film' } },
		{ u1: 'alice' },
		5
	);
	assert.deepEqual(recent, [
		{
			title: 'Film',
			user: 'alice',
			at: Date.parse('2026-11-07T09:00:00Z') / 1000,
			source: 'jellyfin'
		}
	]);
});

test('la lecture en cours réunit Plex et Jellyfin dans une seule carte', () => {
	const plex = mapPlex(
		{
			sessions: [
				{ session_key: '1', full_title: 'Film', user: 'bob', transcode_decision: 'transcode' }
			],
			lan_bandwidth: 8000
		},
		[],
		[{ full_title: 'Vieux', user: 'bob', stopped: 100 }]
	);
	const jelly = {
		source: 'jellyfin',
		streams: [{ id: 'jellyfin:jf:s', title: 'Épisode', decision: 'direct', source: 'jellyfin' }],
		recent: [{ title: 'Récent', user: 'alice', at: 200, source: 'jellyfin' }]
	};
	const merged = mergeNowPlaying([plex, jelly], [], 5);
	assert.equal(merged.mixed, true);
	assert.equal(merged.source, 'tautulli · jellyfin');
	assert.deepEqual(mergeNowPlaying([{ ...jelly, href: 'http://j.lan' }, plex], [], 5).origins, [
		{ name: 'jellyfin', href: 'http://j.lan' },
		{ name: 'tautulli', href: null }
	]);
	assert.deepEqual(
		merged.streams.map((stream) => stream.source),
		['plex', 'jellyfin']
	);
	// Le plus récent d'abord, quel que soit le lecteur.
	assert.deepEqual(
		merged.recent.map((item) => item.title),
		['Récent', 'Vieux']
	);
	assert.equal(merged.idle, 'idle · 1 transcodage');
	assert.equal(merged.bandwidth.lan, 1000000);
	assert.equal(mergeNowPlaying([plex], [], 5).mixed, false);
});

test("les températures du nœud couvrent l'heure, une case par minute, quel que soit le rythme", () => {
	const history = createMinuteHistory(60);
	const start = Date.UTC(2026, 10, 7, 12, 0, 10);
	// Trois relevés dans la même minute : le dernier compte.
	history.add(start, 50, 40);
	history.add(start + 5000, 52, 41);
	let last = history.add(start + 20000, 55, 42);
	assert.equal(last.first.length, 60);
	assert.equal(last.first.at(-1), 55);
	assert.equal(last.second.at(-1), 42);
	assert.equal(last.first.filter((value) => value !== null).length, 1);
	// Dix minutes sans relevé restent vides, rien n'est inventé.
	last = history.add(start + 10 * 60000, 60, 43);
	assert.equal(last.first.at(-1), 60);
	assert.equal(last.first.at(-11), 55);
	assert.deepEqual(last.first.slice(-10, -1), Array(9).fill(null));
	// Au-delà de l'heure, la vieille minute sort.
	last = history.add(start + 70 * 60000, 61, 44);
	assert.equal(last.first.filter((value) => value !== null).length, 1);
});

test('filtrage DNS : AdGuard et Pi-hole additionnés dans la carte réseau', () => {
	const pihole = mapPihole(
		{ queries: { total: 300, blocked: 30 } },
		{ blocking: 'enabled' },
		{ version: { core: { local: { version: 'v6.1' } } } }
	);
	assert.equal(pihole.protection, true);
	assert.equal(pihole.version, 'v6.1');
	const adguard = mapAdguard(
		{ num_dns_queries: 100, num_blocked_filtering: 20, avg_processing_time: 0.03 },
		{ running: true, protection_enabled: true, version: 'v0.107' }
	);
	const net = mapNetwork({ hasTunnel: false, filters: [adguard, pihole] });
	assert.deepEqual(
		net.stats.map((stat) => stat.value),
		['400', '12.5%', '30 ms']
	);
	assert.deepEqual(
		net.checks.map((check) => check.name),
		['AdGuard', 'Protection AdGuard', 'Pi-hole', 'Protection Pi-hole']
	);
	assert.equal(net.state, 'secure');
	assert.equal(net.metrics['pihole.blocked'], '10.0% bloquées');
	assert.equal(net.metrics['dns.queries'], '400 req');
	// Seul, un filtre garde « Protection DNS » ; injoignable, il passe en défaut sans NaN.
	const lone = mapNetwork({
		hasTunnel: false,
		filters: [mapPihole(undefined, undefined, undefined)]
	});
	assert.equal(lone.checks[1].name, 'Protection DNS');
	assert.equal(lone.state, 'dégradé');
	assert.deepEqual(
		lone.stats.map((stat) => stat.value),
		['—', '—', '—']
	);
	assert.ok(!JSON.stringify(lone).includes('NaN'));
	// Masquer « adguard », comme avant, masque la ligne DNS du journal.
	assert.deepEqual(visibleLines([{ text: '[dns] dns 24h 400' }], 'adguard'), []);
});

test('Pi-hole : une seule session, rouverte une fois quand elle expire', async () => {
	forgetSessions();
	/** @type {string[]} */
	const calls = [];
	let sessions = 0;
	let expired = false;
	/** @param {string} url @param {any} [options] */
	const request = async (url, options = {}) => {
		const path = new URL(url).pathname;
		calls.push(`${options.method ?? 'GET'} ${path}`);
		if (path === '/api/auth') {
			sessions += 1;
			return {
				status: 200,
				body: JSON.stringify({ session: { valid: true, sid: `s${sessions}` } })
			};
		}
		if (expired && options.headers?.['X-FTL-SID'] === 's1') return { status: 401, body: '{}' };
		const bodies = {
			'/api/stats/summary': { queries: { total: 10, blocked: 2 } },
			'/api/dns/blocking': { blocking: 'enabled' },
			'/api/info/version': { version: {} }
		};
		return { status: 200, body: JSON.stringify(/** @type {any} */ (bodies)[path] ?? {}) };
	};
	const read = createPihole(
		{ url: 'http://pihole.test', key: 'app' },
		/** @type {any} */ (request)
	);
	const first = await read();
	assert.equal(first.queries, 10);
	await read();
	assert.equal(sessions, 1);
	// Un autre adaptateur pour la même source (config rechargée, carte qui nomme ses sources,
	// rechargement à chaud) reprend la même session au lieu d'en ouvrir une.
	const reloaded = createPihole(
		{ url: 'http://pihole.test', key: 'app' },
		/** @type {any} */ (request)
	);
	await Promise.all([reloaded(), read()]);
	assert.equal(sessions, 1);
	expired = true;
	const after = await read();
	assert.equal(after.blocked, 2);
	assert.equal(sessions, 2);
	assert.equal(calls.filter((call) => call === 'POST /api/auth').length, 2);
});

test('Unraid : nœud, stockage et invités dans les formes de Proxmox', () => {
	const data = {
		info: {
			os: { hostname: 'nas', uptime: '2026-11-01T00:00:00Z' },
			cpu: { cores: 4, threads: 4, packages: { temp: [48] } },
			versions: { core: { unraid: '7.3.2' } }
		},
		metrics: {
			cpu: { percentTotal: 1.6 },
			// `used` compte le cache : c'est le pourcentage qui fait foi.
			memory: {
				total: 4 * 1024 ** 3,
				used: 3.9 * 1024 ** 3,
				percentTotal: 30,
				swapTotal: 0,
				swapUsed: 0
			},
			network: [
				{ name: 'lo', rxSec: 0, txSec: 0, operstate: 'unknown' },
				{ name: 'br0', rxSec: 2048, txSec: 1024, operstate: 'up' }
			]
		},
		array: {
			state: 'STARTED',
			capacity: { kilobytes: { free: '1000', used: '3000', total: '4000' } },
			disks: [
				{ name: 'disk1', fsSize: 3000, fsUsed: 2900, temp: 35, status: 'DISK_OK', numErrors: 0 },
				{ name: 'disk2', fsSize: 1000, fsUsed: 100, temp: 41, status: 'DISK_DSBL', numErrors: 0 }
			],
			parities: [{ name: 'parity', temp: 38, status: 'DISK_OK' }],
			caches: []
		},
		vms: { domains: [{ name: 'Ubuntu', state: 'SHUTOFF' }] },
		docker: { containers: [{ names: ['/files'], state: 'RUNNING' }] }
	};
	const node = mapUnraidNode(data, undefined, Date.parse('2026-11-03T06:00:00Z'));
	assert.equal(node.name, 'NAS');
	assert.equal(node.spec, 'Unraid 7.3.2 · 4c/4t · 4 Go');
	assert.equal(node.uptime, '2j 06h');
	assert.equal(node.ram, 30);
	// La RAM est dans l'anneau, avec ses gigaoctets : pas de barre en double.
	assert.deepEqual(
		node.metrics.map((metric) => metric.label),
		['cpu temp']
	);
	assert.equal(node.ramDetail, '1.2/4 G');
	assert.equal(node.net, '↓ 2.0 Ko/s · ↑ 1.0 Ko/s');
	assert.ok(!JSON.stringify(node).includes('NaN'));
	// Une mesure par disque, parité d'abord, chacune avec sa courbe.
	assert.deepEqual(
		node.disks.map((disk) => `${disk.label} ${disk.value}`),
		['parity 38 °C', 'disk1 35 °C', 'disk2 41 °C']
	);
	assert.equal(
		node.disks.some((disk) => disk.warn),
		false
	);

	const storage = mapUnraidStorage(data);
	assert.deepEqual(
		storage.volumes.map((volume) => volume.name),
		['array', 'disk1', 'disk2']
	);
	assert.equal(storage.volumes[0].pct, 75);
	// Plein à 97 % : en alerte ; désactivé : en alerte aussi, même presque vide.
	assert.equal(storage.volumes[1].alert, true);
	assert.equal(storage.volumes[2].alert, true);
	assert.equal(storage.note, 'started · 2 disques · parité ok');

	const guests = mapUnraidGuests(data, 'http://nas');
	assert.deepEqual(
		guests.guests.map((guest) => `${guest.kind} ${guest.name} ${guest.status}`),
		['VM Ubuntu stopped', 'Docker files running']
	);
	assert.equal(guests.guests[0].cpu, null);
	assert.ok(!JSON.stringify(mapUnraidNode(undefined)).includes('NaN'));
	assert.deepEqual(mapUnraidStorage(undefined).volumes.length, 1);
});

test('notes : le fichier s’écrit d’un coup, et rien n’écrase une version plus récente', () => {
	const dir = mkdtempSync(join(tmpdir(), 'preemdesk-notes-'));
	try {
		assert.deepEqual(readNote(dir, 'absente.md'), { text: '', mtime: 0 });
		const first = writeNote(dir, 'Projets/Maison.md', 'un', 0);
		assert.equal(readNote(dir, 'Projets/Maison.md').text, 'un');
		// Modifiée ailleurs entre-temps : refusé, sauf à le demander.
		assert.throws(() => writeNote(dir, 'Projets/Maison.md', 'deux', first.mtime + 1), NoteConflict);
		assert.equal(readNote(dir, 'Projets/Maison.md').text, 'un');
		writeNote(dir, 'Projets/Maison.md', 'deux', first.mtime + 1, true);
		assert.equal(readNote(dir, 'Projets/Maison.md').text, 'deux');
		// Rien de temporaire ne reste à côté, et personne ne sort du dossier.
		assert.deepEqual(readdirSync(join(dir, 'Projets')), ['Maison.md']);
		assert.throws(() => writeNote(dir, '../hors.md', 'x', 0, true), /hors de son dossier/);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('caméras : une image à la taille de la vignette, sans relire la config à chaque image', async () => {
	assert.equal(cameraHeight(170), 240);
	assert.equal(cameraHeight(300), 360);
	assert.equal(cameraHeight(5000), 720);
	assert.equal(cameraHeight('n’importe quoi'), 360);
	assert.equal(cameraHeight(-1), 360);

	/** @type {string[]} */
	const asked = [];
	const frigate = createFrigate(
		{ url: 'http://frigate.test' },
		/** @type {any} */ (
			async (/** @type {string} */ url) => {
				asked.push(url);
				return url.endsWith('/api/config')
					? { status: 200, body: JSON.stringify({ cameras: { salon: {} } }) }
					: { status: 200, buffer: Buffer.from('jpg') };
			}
		)
	);
	await frigate.image('salon', 240);
	await frigate.image('salon', 240);
	assert.equal(await frigate.image('ailleurs'), null);
	assert.deepEqual(asked, [
		'http://frigate.test/api/config',
		'http://frigate.test/api/salon/latest.jpg?height=240&h=240',
		'http://frigate.test/api/salon/latest.jpg?height=240&h=240'
	]);
	// Le direct : seulement pour une caméra connue de Frigate.
	assert.deepEqual(await frigate.liveUrl('salon', 360), {
		url: 'http://frigate.test/api/salon?fps=5&height=360&h=360',
		headers: {},
		insecure: false
	});
	assert.equal(await frigate.liveUrl('ailleurs'), null);
});

test('Frigate : avec des identifiants, une session par cookie, rouverte quand elle expire', async () => {
	forgetSessions();
	/** @type {string[]} */
	const asked = [];
	let logins = 0;
	let refuse = false;
	const frigate = createFrigate(
		{ url: 'https://frigate.test:8971', login: 'vue!secret', insecure: true },
		/** @type {any} */ (
			async (/** @type {string} */ url, /** @type {any} */ options) => {
				const path = url.replace('https://frigate.test:8971', '');
				asked.push(
					`${path} ${options?.headers?.Cookie ?? ''} ${options?.insecure ? 'insecure' : ''}`.trim()
				);
				if (path === '/api/login') {
					const { user, password } = JSON.parse(options.body);
					if (user !== 'vue' || password !== 'secret') return { status: 401, headers: {} };
					logins += 1;
					return {
						status: 200,
						headers: { 'set-cookie': [`frigate_token=t${logins}; Path=/; HttpOnly`] }
					};
				}
				if (refuse && options?.headers?.Cookie === 'frigate_token=t1') {
					return { status: 401, body: '' };
				}
				return { status: 200, body: '0.16.2-abc' };
			}
		)
	);
	assert.equal(await frigate.version(), '0.16.2-abc');
	// Le jeton expire : Frigate refuse, la session se rouvre une fois, sans erreur.
	refuse = true;
	assert.equal(await frigate.version(), '0.16.2-abc');
	assert.equal(logins, 2);
	assert.deepEqual(asked, [
		'/api/login  insecure',
		'/api/version frigate_token=t1 insecure',
		'/api/version frigate_token=t1 insecure',
		'/api/login  insecure',
		'/api/version frigate_token=t2 insecure'
	]);
	// De mauvais identifiants se disent clairement.
	forgetSessions();
	const wrong = createFrigate(
		{ url: 'https://frigate.test:8971', login: 'vue!faux' },
		/** @type {any} */ (async () => ({ status: 401, headers: {} }))
	);
	await assert.rejects(wrong.version(), /identifiants refusés/);
	forgetSessions();
});

test('Portainer : les environnements sans snapshots, le nom de l’hôte relu rarement', async () => {
	/** @type {string[]} */
	const asked = [];
	const read = createPortainer(
		{ url: 'https://portainer.test', key: 'k' },
		/** @type {any} */ (
			async (/** @type {string} */ url) => {
				asked.push(url.replace('https://portainer.test', ''));
				if (url.endsWith('/api/endpoints?excludeSnapshots=true')) return [{ Id: 2 }];
				if (url.endsWith('/docker/info')) return { Name: 'docker-host' };
				return [];
			}
		)
	);
	assert.deepEqual((await read()).hosts, [{ name: 'docker-host' }]);
	await read();
	assert.equal(asked.filter((path) => path.endsWith('/docker/info')).length, 1);
	assert.ok(
		asked.every((path) => !path.endsWith('/api/endpoints')),
		'jamais les snapshots'
	);
});

test('Proxmox : une courbe longue se relit moins souvent qu’une courte', () => {
	assert.equal(rrdTtl('hour'), 60000);
	assert.equal(rrdTtl('day'), 300000);
	assert.equal(rrdTtl('year'), 1800000);
	assert.equal(rrdTtl('inconnu'), 60000);
});

test('Lidarr : albums additionnés par artiste, calendrier et sorties', () => {
	const counters = mapCounters({
		artists: [{ statistics: { albumCount: 12 } }, { statistics: { albumCount: 3 } }, {}],
		albumsWanted: 4
	});
	assert.deepEqual(counters.items[0], {
		key: 'albums',
		label: 'albums',
		value: '15',
		sub: 'lidarr · 4 wanted',
		color: 'var(--sec)'
	});
	assert.equal(counters.metrics['lidarr.albums'], '15 albums');
	assert.equal(mapCounters({ artists: undefined }).items[0].value, '—', 'Lidarr en panne');

	const now = new Date('2026-11-03T12:00:00');
	const albums = [
		{
			title: 'Disque',
			releaseDate: '2026-11-04T00:00:00Z',
			artist: { artistName: 'Groupe' },
			statistics: { trackFileCount: 0 }
		}
	];
	const { items } = mapCalendar([], [], now, albums);
	assert.deepEqual(
		items.map((i) => `${i.title} ${i.source}`),
		['Groupe — Disque lidarr']
	);
	const { days } = mapReleases([], [], { now, albums });
	assert.deepEqual(days[1].items, [{ title: 'Groupe — Disque', kind: 'album', ready: false }]);
});

test('gravités : écrites en anglais ou en français, lues partout en anglais', async () => {
	const v = await import('valibot');
	const { EditsSchema } = await import('#lib/config/schema.js');
	const yaml = `providers:
  proxmox: { url: http://10.0.0.10:8006, node: pve, token: x, severity: critique }
  pihole: { url: http://10.0.0.11, key: x, severity: warning }
services:
  - group: infra
    items:
      - { name: Coffre, href: http://10.0.0.20, severity: alerte }
      - { name: Web, href: http://10.0.0.21, severity: critical }
layouts:
  desktop: { plateau: { cols: 10, rows: 10 }, widgets: [] }
`;
	const { config, errors } = parseConfigText(yaml, {});
	assert.deepEqual(errors, []);
	assert.equal(severityOf('proxmox', config.providers), 'critical');
	assert.equal(severityOf('pihole', config.providers), 'warning');
	assert.deepEqual(
		config.services[0].items.map((/** @type {any} */ item) => item.severity),
		['warning', 'critical']
	);
	// Une alerte critique le reste de bout en bout : la tuile tombée de Web part en critique.
	const alerts = buildAlerts({
		services: [{ name: 'Web', state: 'off', meta: 'hors ligne', severity: 'critical' }]
	});
	assert.equal(alerts[0].severity, 'critical');
	// L'interface envoie l'anglais ; un mot français reçu est converti avant d'être écrit.
	const edits = v.parse(EditsSchema, {
		revision: 1,
		severities: { providers: { proxmox: 'critique' } }
	});
	assert.equal(edits.severities?.providers?.proxmox, 'critical');
	assert.ok(
		!v.safeParse(EditsSchema, { revision: 1, severities: { providers: { proxmox: 'grave' } } })
			.success
	);
});

test('onglet GRAVITÉ : toute source déclarée qui a une gravité, sous son nom', () => {
	const choices = severityChoices({
		proxmox: { url: 'x' },
		'pve-garage': { kind: 'proxmox', url: 'x', severity: 'info' },
		unraid: { url: 'x' },
		nut: { host: 'x' },
		sonarr: { url: 'x', key: 'x' }
	});
	assert.deepEqual(choices, [
		{ id: 'proxmox', severity: 'critical' },
		{ id: 'pve-garage', severity: 'info' },
		{ id: 'unraid', severity: 'critical' },
		{ id: 'nut', severity: 'warning' }
	]);
	assert.deepEqual(severityChoices(undefined), []);
});

test('Hyperviseur : charge par cœur, cache du noyau et RAM par propriétaire', async () => {
	const { coreLoads, parseKernelCache, readCpuCounters } =
		await import('#lib/providers/sensors.js');
	const { ramParts } = await import('#lib/providers/proxmox.js');
	const { mapUnraidNode } = await import('#lib/providers/unraid.js');
	/** @param {number} idle0 @param {number} user0 @param {number} idle1 @param {number} user1 */
	const scrape = (idle0, user0, idle1, user1) =>
		[
			`node_cpu_seconds_total{cpu="0",mode="idle"} ${idle0}`,
			`node_cpu_seconds_total{cpu="0",mode="user"} ${user0}`,
			`node_cpu_seconds_total{cpu="1",mode="idle"} ${idle1}`,
			`node_cpu_seconds_total{cpu="1",mode="iowait"} 0`,
			`node_cpu_seconds_total{cpu="1",mode="user"} ${user1}`
		].join('\n');
	const before = readCpuCounters(scrape(100, 100, 100, 100));
	// Cœur 0 : 9 s de travail sur 10 ; cœur 1 : 1 sur 10.
	assert.deepEqual(
		coreLoads(before, readCpuCounters(scrape(101, 109, 109, 101)))?.map(Math.round),
		[90, 10]
	);
	assert.equal(coreLoads(undefined, before), null);
	assert.equal(coreLoads(before, before), null);
	assert.equal(
		parseKernelCache(
			'node_memory_Cached_bytes 6e9\nnode_memory_Buffers_bytes 1e9\nnode_memory_SReclaimable_bytes 1e9\nnode_memory_MemTotal_bytes 32e9'
		),
		8e9
	);
	assert.equal(parseKernelCache(''), null);

	const status = { memory: { used: 20, total: 32 } };
	const guests = [
		{ node: 'n', status: 'running', name: 'docker', mem: 6 },
		{ node: 'n', status: 'running', name: 'media', mem: 10 },
		{ node: 'n', status: 'stopped', name: 'off', mem: 4 },
		{ node: 'other', status: 'running', name: 'away', mem: 4 }
	];
	assert.deepEqual(
		ramParts(status, guests, 'n', 9)?.map((part) => `${part.name} ${part.bytes} ${part.kind}`),
		['media 10 guest', 'docker 6 guest', 'hôte 4 host', 'cache du noyau 9 cache', 'libre 3 free']
	);
	// Des invités qui déclarent plus que l'utilisé sont ramenés à lui ; le cache ne dépasse pas le libre.
	const crowded = ramParts({ memory: { used: 8, total: 10 } }, guests, 'n', 50) ?? [];
	assert.deepEqual(
		crowded.map((part) => part.bytes),
		[5, 3, 0, 2, 0]
	);
	assert.equal(ramParts({}, guests, 'n', null), null);

	const unraid = mapUnraidNode({
		metrics: {
			cpu: { percentTotal: 20, cpus: [{ percentTotal: 30 }, { percentTotal: 10 }] },
			memory: { total: 100, used: 90, free: 10, buffcache: 60, percentTotal: 30 }
		}
	});
	assert.deepEqual(unraid.cores, [30, 10]);
	assert.deepEqual(
		unraid.ramParts?.map((part) => `${part.name} ${part.bytes}`),
		['système 30', 'cache du noyau 60', 'libre 10']
	);
	assert.equal(mapUnraidNode(undefined).cores, null);
});

test('Unraid : un disque de l’array n’alerte qu’au seuil critique, l’array et les caches comme d’habitude', () => {
	const kib = (/** @type {number} */ to) => to * 1024 ** 3;
	const storage = mapUnraidStorage({
		array: {
			state: 'STARTED',
			capacity: { kilobytes: { used: kib(15), total: kib(22) } },
			disks: [
				{ name: 'disk1', fsSize: kib(16), fsUsed: kib(14.7), status: 'DISK_OK' },
				{ name: 'disk2', fsSize: kib(6), fsUsed: kib(5.9), status: 'DISK_OK' }
			],
			caches: [{ name: 'cache', fsSize: kib(1), fsUsed: kib(0.95), status: 'DISK_OK' }]
		}
	});
	const titles = buildAlerts({ volumes: storage.volumes }).map((alert) => alert.title);
	// disk1 à 92 % : rien ; disk2 à 98 % : critique ; le cache à 95 % : alerte ; l'array à 68 % : rien.
	assert.deepEqual(titles, ['Stockage disk2 à 98 %', 'Stockage cache à 95 %']);
});

test('météo : Open-Meteo devient le temps qu’il fait, les prochaines heures et 5 jours', async () => {
	const { mapWeather, weatherKind } = await import('#lib/providers/weather.js');
	assert.equal(weatherKind(0).kind, 'clear');
	assert.equal(weatherKind(81).label, 'averses');
	assert.equal(weatherKind(95).kind, 'storm');
	const now = Date.UTC(2026, 10, 17, 14, 30);
	const hour0 = Date.UTC(2026, 10, 17, 14) / 1000;
	const raw = {
		current: {
			temperature_2m: 11.4,
			apparent_temperature: 8.2,
			relative_humidity_2m: 82,
			weather_code: 80,
			wind_speed_10m: 17.6,
			is_day: 1
		},
		hourly: {
			// Une heure déjà passée, puis l'heure en cours : la carte part de celle-ci.
			time: Array.from({ length: 16 }, (_, i) => hour0 + (i - 1) * 3600),
			temperature_2m: Array.from({ length: 16 }, (_, i) => 10 + (i % 3)),
			precipitation_probability: [90, 10, 20, 70, ...Array(12).fill(0)],
			weather_code: Array(16).fill(61)
		},
		daily: {
			time: Array.from({ length: 6 }, (_, i) => hour0 + i * 86400),
			temperature_2m_min: [5, 6, 4, 3, -2, 1],
			temperature_2m_max: [12, 13, 12, 15, 3, 9],
			precipitation_probability_max: [80, 60, 20, 0, 40, 70],
			weather_code: [80, 61, 3, 0, 73, 95]
		}
	};
	const weather = mapWeather(raw, 'Lyon', now);
	assert.equal(weather.temp, 11);
	assert.equal(weather.feels, 8);
	assert.equal(weather.label, 'averses');
	assert.equal(weather.hours.length, 12);
	assert.equal(weather.hours[0].at, hour0 * 1000);
	// La pluie à 70 % tombe deux heures après l'heure en cours (l'heure passée, à 90 %, ne compte plus).
	assert.deepEqual(weather.rainSoon, { inHours: 2, pct: 70 });
	assert.deepEqual(
		weather.days.map((day) => day.kind),
		['rain', 'cloudy', 'clear', 'snow', 'storm']
	);
	// Une réponse vide ne donne ni NaN ni plantage.
	const empty = mapWeather({}, 'Nulle part', now);
	assert.equal(empty.temp, null);
	assert.deepEqual(empty.hours, []);
	assert.equal(empty.rainSoon, null);
});

test('les flux du bandeau : RSS, Atom, texte seul, liens http(s), mêlés et gardés', async () => {
	const { parseFeed, mixFeeds, createFeeds } = await import('#lib/providers/feeds.js');
	const rss = `<?xml version="1.0"?><rss><channel><title>Le Blog</title>
		<item><title><![CDATA[Claude &amp; <b>Svelte</b>]]></title><link>/billet-1</link>
			<pubDate>Tue, 17 Nov 2026 10:00:00 GMT</pubDate></item>
		<item><title>Piège &#8217;&lt;script&gt;alert(1)&lt;/script&gt;</title><link>javascript:alert(1)</link></item>
		<item><title></title><link>https://vide.example</link></item>
	</channel></rss>`;
	const blog = parseFeed(rss, 'https://blog.example/feed');
	assert.equal(blog.title, 'Le Blog');
	assert.deepEqual(blog.items[0], {
		title: 'Claude & Svelte',
		href: 'https://blog.example/billet-1',
		at: Date.parse('2026-11-17T10:00:00Z')
	});
	// Les balises échappées disparaissent, un lien qui n'est pas http(s) aussi ; un titre vide ne compte pas.
	assert.deepEqual(blog.items[1], { title: 'Piège ’alert(1)', href: null, at: null });
	assert.equal(blog.items.length, 2);

	const atom = `<feed xmlns="http://www.w3.org/2005/Atom"><title type="text">Atome</title>
		<entry><title>Premier</title><link rel="self" href="https://x.example/self"/>
			<link rel="alternate" href="https://x.example/premier"/><updated>2026-11-16T08:00:00Z</updated></entry></feed>`;
	const parsed = parseFeed(atom);
	assert.equal(parsed.title, 'Atome');
	assert.equal(parsed.items[0].href, 'https://x.example/premier');

	// Le plus récent de chaque flux d'abord, à tour de rôle.
	const mixed = mixFeeds([
		{
			name: 'A',
			items: [
				{ title: 'a1', href: null, at: 1 },
				{ title: 'a2', href: null, at: 2 }
			]
		},
		{ name: 'B', items: [{ title: 'b1', href: null, at: 5 }] }
	]);
	assert.deepEqual(
		mixed.map((item) => `${item.source}:${item.title}`),
		['A:a2', 'B:b1', 'A:a1']
	);

	// Une redirection suivie ; relu dans le quart d'heure, le flux sort du cache ; tombé, il garde ses titres.
	let calls = 0;
	let down = false;
	/** @type {any} */
	const request = async (/** @type {string} */ url) => {
		calls++;
		if (down) throw new Error('injoignable');
		if (url === 'http://feed.example/rss')
			return { status: 301, headers: { location: 'https://feed.example/rss' }, body: '' };
		return { status: 200, headers: {}, body: rss };
	};
	const read = createFeeds([{ url: 'http://feed.example/rss' }], request);
	const first = await read();
	assert.equal(first[0].source, 'Le Blog');
	assert.equal(first[0].href, 'https://feed.example/billet-1');
	assert.equal(calls, 2);
	await read();
	assert.equal(calls, 2);
	const named = createFeeds([{ name: 'KORBEN', url: 'https://feed.example/rss' }], request);
	down = true;
	assert.deepEqual(await named(), []);
	down = false;
	assert.equal((await named())[0].source, 'KORBEN');
});

test('latence : médiane, gigue et pertes de quelques connexions', async () => {
	const { latencyStats, measureLatency } = await import('#lib/providers/latency.js');
	assert.deepEqual(latencyStats([10, 12, 11, null, 30]), { ms: 11.5, jitter: 7.3, loss: 20 });
	assert.deepEqual(latencyStats([null, null]), { ms: null, jitter: null, loss: 100 });
	assert.deepEqual(latencyStats([8]), { ms: 8, jitter: 0, loss: 0 });
	const times = [20, 22, 21, 23, 20];
	/** @type {any} */
	const fake = async () => times.shift() ?? null;
	assert.deepEqual(await measureLatency({ host: 'x', port: 443 }, fake), {
		ms: 21,
		jitter: 2,
		loss: 0
	});
});

test('test de débit : le protocole de LibreSpeed contre un serveur local', async () => {
	const { createServer } = await import('node:http');
	const { runSpeedtest, serverUrl, ownServer } = await import('#lib/providers/speedtest.server.js');
	assert.equal(
		serverUrl(
			{ name: 'x', server: '//a.example/backend', dlURL: 'garbage.php', ulURL: '', pingURL: '' },
			'garbage.php'
		),
		'https://a.example/backend/garbage.php'
	);
	assert.equal(
		serverUrl(ownServer('http://box:8080'), 'backend/empty.php'),
		'http://box:8080/backend/empty.php'
	);

	const chunk = Buffer.alloc(64 * 1024, 7);
	const server = createServer((req, res) => {
		if (req.url?.startsWith('/backend/garbage.php')) {
			res.writeHead(200);
			let sent = 0;
			const push = () => {
				while (sent < 25 * 1024 * 1024 && res.write(chunk)) sent += chunk.length;
				if (sent >= 25 * 1024 * 1024) res.end();
			};
			res.on('drain', push);
			push();
			return;
		}
		req.resume();
		req.on('end', () => res.end());
	});
	await new Promise((done) => server.listen(0, '127.0.0.1', () => done(null)));
	const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
	try {
		const result = await runSpeedtest({ server: `http://127.0.0.1:${port}/`, seconds: 0.6 });
		assert.ok(result.down > 0, `descente ${result.down}`);
		assert.ok(result.up > 0, `montée ${result.up}`);
		assert.ok(result.ping !== null);
		assert.equal(result.server, `127.0.0.1:${port}`);
	} finally {
		server.closeAllConnections();
		server.close();
	}
});

test('débit : alertes (coupure critique, le reste orange) et lecture de Speedtest Tracker et MySpeed', async () => {
	const { speedAlerts } = await import('#lib/providers/latency.js');
	const { mapTracker, mapMySpeed } = await import('#lib/providers/speedsources.js');
	const target = (/** @type {string} */ name, /** @type {any} */ now) => ({
		name,
		host: `${name}:443`,
		now
	});
	const alerts = speedAlerts({
		targets: [
			target('INTERNET', { ms: null, jitter: null, loss: 100 }),
			target('BOX', { ms: 140, jitter: 3, loss: 20 }),
			target('DNS', { ms: 12, jitter: 1, loss: 0 }),
			target('NEUF', null)
		],
		speedtest: { last: { down: 300 }, down: [900, 950, 920, 300], error: null, running: false }
	});
	assert.deepEqual(
		alerts.map((alert) => [alert.id, alert.severity, alert.meta]),
		[
			['latency:INTERNET', 'critical', 'INTERNET:443'],
			['latency:BOX', 'warning', '140 ms · pertes 20 %'],
			['speedtest:down', 'warning', '300 Mb/s (médiane : 920 Mb/s)']
		]
	);
	// Trop peu de tests pour une médiane, ou un débit normal : rien ; un test raté : orange.
	assert.deepEqual(speedAlerts({ speedtest: { last: { down: 10 }, down: [900, 10] } }), []);
	assert.equal(
		speedAlerts({ speedtest: { error: 'injoignable', running: false } })[0].severity,
		'warning'
	);

	// Speedtest Tracker : octets par seconde, le plus récent d'abord, les tests ratés écartés.
	const tracker = mapTracker({
		data: [
			{
				status: 'completed',
				download: 117_500_000,
				upload: 75_000_000,
				ping: 9.4,
				created_at: '2026-11-18T10:00:00Z',
				data: { ping: { jitter: 0.6 }, server: { name: 'Paris' } }
			},
			{ status: 'failed', download: null, upload: null, created_at: '2026-11-18T09:00:00Z' },
			{
				status: 'completed',
				download: 115_000_000,
				upload: 74_000_000,
				ping: 10,
				created_at: '2026-11-17T10:00:00Z'
			}
		]
	});
	assert.deepEqual(tracker.last, {
		at: Date.parse('2026-11-18T10:00:00Z'),
		down: 940,
		up: 600,
		ping: 9.4,
		jitter: 0.6,
		server: 'Paris'
	});
	assert.deepEqual(tracker.down, [920, 940]);

	// MySpeed : déjà en Mb/s ; un test raté vaut -1 et porte son erreur.
	const myspeed = mapMySpeed([
		{
			download: 512.3,
			upload: 98.1,
			ping: 12,
			jitter: 1.2,
			serverName: 'Lyon',
			created: '2026-11-18T08:00:00Z'
		},
		{ download: -1, upload: -1, ping: -1, error: 'timeout', created: '2026-11-18T07:00:00Z' }
	]);
	assert.equal(myspeed.last?.down, 512.3);
	assert.equal(myspeed.down.length, 1);
	assert.equal(mapMySpeed(null).last, null);
});

test('Home Assistant : résumé de la maison, entités lues selon leur domaine', () => {
	const states = [
		{ entity_id: 'light.salon', state: 'on', attributes: { friendly_name: 'Salon' } },
		{ entity_id: 'light.cuisine', state: 'off', attributes: {} },
		{
			entity_id: 'binary_sensor.porte',
			state: 'on',
			attributes: { device_class: 'door', friendly_name: 'Porte' }
		},
		{ entity_id: 'binary_sensor.couloir', state: 'off', attributes: { device_class: 'motion' } },
		{ entity_id: 'person.alex', state: 'home', attributes: {} },
		{ entity_id: 'person.sam', state: 'not_home', attributes: {} },
		{ entity_id: 'sensor.cave', state: 'unavailable', attributes: {} },
		{
			entity_id: 'sensor.temp',
			state: '21.37',
			attributes: { unit_of_measurement: '°C', friendly_name: 'Température' }
		},
		{
			entity_id: 'climate.salon',
			state: 'heat',
			attributes: { current_temperature: 20.5, temperature: 21 }
		},
		{ notAnEntity: true }
	];
	const { summary, entities } = mapHome(states, [
		'sensor.temp',
		'binary_sensor.porte',
		'climate.salon',
		'sensor.cave',
		'switch.absente'
	]);
	assert.deepEqual(
		[summary.lights.count, summary.open.count, summary.motion.count, 'unavailable' in summary],
		[1, 1, 0, false]
	);
	assert.deepEqual([summary.people.count, summary.people.total], [1, 2]);
	assert.deepEqual(summary.lights.names, ['Salon']);
	assert.deepEqual(
		[entities['sensor.temp'].value, entities['sensor.temp'].unit, entities['sensor.temp'].name],
		[21.37, '°C', 'Température']
	);
	assert.deepEqual(
		[entities['binary_sensor.porte'].active, entities['binary_sensor.porte'].text],
		[true, 'ouverte']
	);
	assert.deepEqual([entities['climate.salon'].value, entities['climate.salon'].target], [20.5, 21]);
	assert.equal(entities['sensor.cave'].text, 'indisponible');
	assert.equal(entities['sensor.cave'].value, null);
	assert.equal(entities['switch.absente'].missing, true);
	// Ce qu'aucune carte ne nomme ne part pas au navigateur.
	assert.equal(entities['light.cuisine'], undefined);
	// Une réponse illisible ne fait rien tomber.
	assert.equal(mapHome(/** @type {any} */ (null), []).summary.lights.count, 0);
});

test('Home Assistant : les entités nommées par les cartes, sans doublon', () => {
	assert.deepEqual(
		wantedEntities([
			{ type: 'home', options: { entities: ['sensor.a', { entity: 'light.b', name: 'B' }] } },
			{ type: 'home', options: { entities: ['sensor.a', 'pas-une-entite', 42] } },
			{ type: 'node' }
		]),
		['sensor.a', 'light.b']
	);
});

test('Home Assistant : l’historique devient une courbe régulière, la dernière valeur à chaque point', () => {
	const now = Date.parse('2026-11-18T12:00:00Z');
	const at = (/** @type {number} */ hoursAgo) => new Date(now - hoursAgo * 3600_000).toISOString();
	const curves = curvesOf(
		[
			[
				{ entity_id: 'sensor.t', state: '20', last_changed: at(23) },
				{ state: '22.5', last_changed: at(12) },
				{ state: 'unavailable', last_changed: at(6) },
				{ state: '21', last_changed: at(1) }
			],
			[]
		],
		now
	);
	const curve = curves['sensor.t'];
	assert.equal(curve.length, 48);
	// Avant le premier relevé, rien ; ensuite la dernière valeur connue, une coupure laisse un trou.
	assert.equal(curve[0], null);
	assert.equal(curve[2], 20);
	assert.equal(curve[24], 22.5);
	assert.equal(curve[40], null);
	assert.equal(curve[47], 21);
	assert.deepEqual(curvesOf(/** @type {any} */ ('pas une liste'), now), {});
});

test('Home Assistant : alertes des entités choisies, d’elles-mêmes ou par seuil', () => {
	const now = Date.parse('2026-11-18T12:00:00Z');
	const ago = (/** @type {number} */ minutes) => new Date(now - minutes * 60_000).toISOString();
	const home = mapHome(
		[
			{
				entity_id: 'binary_sensor.fumee',
				state: 'on',
				attributes: { device_class: 'smoke', friendly_name: 'Fumée' }
			},
			{ entity_id: 'binary_sensor.fuite', state: 'off', attributes: { device_class: 'moisture' } },
			{ entity_id: 'sensor.cave', state: '31.4', attributes: { unit_of_measurement: '°C' } },
			{ entity_id: 'sensor.frigo', state: '2', attributes: { unit_of_measurement: '°C' } },
			{
				entity_id: 'binary_sensor.porte',
				state: 'on',
				last_changed: ago(45),
				attributes: { device_class: 'door', friendly_name: 'Porte' }
			},
			{
				entity_id: 'binary_sensor.fenetre',
				state: 'on',
				last_changed: ago(5),
				attributes: { device_class: 'window' }
			},
			{ entity_id: 'binary_sensor.autre', state: 'on', attributes: { device_class: 'smoke' } }
		],
		[
			'binary_sensor.fumee',
			'binary_sensor.fuite',
			'sensor.cave',
			'sensor.frigo',
			'binary_sensor.porte',
			'binary_sensor.fenetre'
		]
	);
	const specs = entitySpecs([
		{
			type: 'home',
			options: {
				entities: [
					'binary_sensor.fumee',
					'binary_sensor.fuite',
					{ entity: 'sensor.cave', name: 'Cave', alert: { above: 28, severity: 'critical' } },
					{ entity: 'sensor.frigo', alert: { below: 3 } },
					{ entity: 'binary_sensor.porte', alert: { open: 30 } },
					{ entity: 'binary_sensor.fenetre', alert: { open: 30 } }
				]
			}
		}
	]);
	const alerts = homeAlerts(home, specs, now);
	assert.deepEqual(
		alerts.map((a) => [a.id, a.severity, a.title]),
		[
			['home:binary_sensor.fumee', 'critical', 'Fumée : fumée détectée'],
			['home:sensor.cave', 'critical', 'Cave : 31,4 °C, au-dessus de 28'],
			['home:sensor.frigo', 'warning', 'sensor.frigo : 2 °C, en dessous de 3'],
			['home:binary_sensor.porte:open', 'warning', 'Porte : ouverte depuis 45 min']
		]
	);
	// Une entité qu'aucune carte ne nomme n'alerte pas, même un détecteur de fumée.
	assert.equal(homeAlerts(home, [], now).length, 0);
	// `alert: false` coupe aussi l'alerte d'un détecteur de danger.
	assert.equal(homeAlerts(home, [{ entity: 'binary_sensor.fumee', alert: false }], now).length, 0);
});

test('mapCatalog : ce que chaque entité peut surveiller, pour la colonne ALARME', () => {
	const [smoke, door, light, temp] = mapCatalog([
		{ entity_id: 'binary_sensor.fumee', state: 'off', attributes: { device_class: 'smoke' } },
		{ entity_id: 'light.salon', state: 'on', attributes: {} },
		{ entity_id: 'sensor.temp', state: '21.5', attributes: { unit_of_measurement: '°C' } },
		{ entity_id: 'binary_sensor.porte', state: 'off', attributes: { device_class: 'door' } }
	]).sort((a, b) => a.id.localeCompare(b.id));
	assert.equal(smoke.id, 'binary_sensor.fumee');
	assert.ok(smoke.danger && !smoke.on && !smoke.numeric);
	assert.deepEqual([door.on, door.danger, door.numeric], ['ouverte', '', false]);
	assert.deepEqual([light.on, light.numeric], ['allumé', false]);
	assert.deepEqual([temp.numeric, temp.unit, temp.on], [true, '°C', '']);
});

test('/metrics : services, latences et alertes au format Prometheus', async () => {
	const { prometheusText } = await import('#lib/providers/metrics.js');
	const text = prometheusText({
		configErrors: 1,
		services: [
			{ name: 'Sonarr', group: 'medias', state: 'up', spark: [20, 42] },
			{ name: 'Mi"x\\', state: 'off', spark: [0] },
			{ name: 'Lent', state: 'warn', spark: [900] },
			{ name: 'Muet', state: 'unknown', spark: [] }
		],
		alerts: [{ severity: 'critical' }, { severity: 'warning', muted: 123 }]
	});
	assert.match(text, /^preemdesk_config_errors 1$/m);
	assert.match(text, /^preemdesk_service_up\{name="Sonarr",group="medias"\} 1$/m);
	assert.match(text, /^preemdesk_service_up\{name="Mi\\"x\\\\"\} 0$/m);
	assert.match(text, /^preemdesk_service_up\{name="Lent"\} 0$/m);
	assert.doesNotMatch(text, /Muet/);
	assert.match(text, /^preemdesk_service_latency_seconds\{name="Sonarr",group="medias"\} 0\.042$/m);
	assert.doesNotMatch(text, /latency_seconds\{name="Mi/);
	assert.match(text, /^preemdesk_alerts\{severity="critical"\} 1$/m);
	assert.match(text, /^preemdesk_alerts\{severity="warning"\} 0$/m);
	assert.match(text, /^preemdesk_alerts_muted 1$/m);
	// Démo ou relevé tombé : Preemdesk seul.
	const bare = prometheusText({ configErrors: 0, services: null, alerts: null });
	assert.doesNotMatch(bare, /preemdesk_(service|alerts)/);
	assert.ok(bare.endsWith('\n'));
});

test("Tautulli : la carte et ses affiches ne lisent l'activité qu'une fois", async () => {
	const { createMedia } = await import('#lib/providers/media.js');
	let reads = 0;
	const json = async (/** @type {string} */ url) => {
		if (url.includes('cmd=get_activity')) {
			reads++;
			return {
				response: { data: { stream_count: 1, sessions: [{ session_key: '7', thumb: '/t' }] } }
			};
		}
		return { response: { data: { data: [] } } };
	};
	const request = async () => ({
		status: 200,
		buffer: Buffer.from('x'),
		headers: { 'content-type': 'image/jpeg' }
	});
	const media = createMedia(
		{ tautulli: { url: 'http://tautulli.test', key: 'k' } },
		/** @type {any} */ (json),
		/** @type {any} */ (request)
	);
	await media.plexNow();
	await Promise.all([media.poster('7'), media.poster('7')]);
	assert.equal(reads, 1);
});

test('docker : le socket ou un proxy, les mêmes conteneurs que Portainer', async () => {
	assert.deepEqual(dockerEndpoint('unix:///var/run/docker.sock'), {
		base: 'http://docker',
		settings: { label: 'Docker', socketPath: '/var/run/docker.sock' }
	});
	assert.equal(dockerEndpoint('http://socket-proxy:2375/').base, 'http://socket-proxy:2375');
	/** @type {{ url: string, socketPath?: string }[]} */
	const asked = [];
	const json = async (/** @type {string} */ url, /** @type {any} */ settings) => {
		asked.push({ url, socketPath: settings.socketPath });
		if (url.endsWith('/info')) return { Name: 'docker-host' };
		return [{ Id: 'a', Names: ['/sonarr'], State: 'running', Status: 'Up 2 hours' }];
	};
	const read = createDocker({ url: 'unix:///var/run/docker.sock' }, json);
	const docker = await read();
	assert.equal(docker.source, 'docker');
	assert.deepEqual(docker.hosts, [{ name: 'docker-host' }]);
	assert.equal(docker.running, 1);
	await read();
	// Le nom de l'hôte n'est pas relu à chaque relevé.
	assert.equal(asked.filter((call) => call.url.endsWith('/info')).length, 1);
	assert.ok(asked.every((call) => call.socketPath === '/var/run/docker.sock'));
});

test('docker : les étiquettes ajoutent des tuiles, le YAML l’emporte', () => {
	const labelled = labelledServices([
		{
			name: 'sonarr',
			Labels: {
				'preemdesk.name': 'Sonarr',
				'preemdesk.href': 'https://sonarr.example.org',
				'preemdesk.group': 'Médias',
				'preemdesk.ping': 'false'
			}
		},
		{
			name: 'evil',
			Labels: { 'preemdesk.name': 'Piège', 'preemdesk.href': 'javascript:alert(1)' }
		},
		{ name: 'bare', Labels: { 'preemdesk.name': 'Sans adresse' } },
		{ name: 'plain' }
	]);
	assert.deepEqual(labelled, [
		{
			group: 'Médias',
			item: { name: 'Sonarr', href: 'https://sonarr.example.org', container: 'sonarr', ping: false }
		}
	]);
	const groups = [{ group: 'Médias', items: [{ name: 'Radarr', href: 'http://radarr:7878' }] }];
	const merged = withLabelled(groups, [
		...labelled,
		{ group: 'Autres', item: { name: 'radarr', href: 'http://autre' } }
	]);
	assert.deepEqual(
		merged.map((group) => [group.group, group.items.map((item) => item.name)]),
		[['Médias', ['Radarr', 'Sonarr']]]
	);
	// La config d'origine n'est pas touchée.
	assert.equal(groups[0].items.length, 1);
});

test('docker : labels étendus (icon, meta, severity, frame, ignore) et preemdesk.api', () => {
	const containers = [
		{
			Id: 'c1',
			Names: ['/grafana'],
			State: 'running',
			Status: 'Up 2 hours',
			Labels: {
				'preemdesk.name': 'Grafana',
				'preemdesk.href': 'https://grafana.example.org',
				'preemdesk.group': 'Monitoring',
				'preemdesk.icon': 'grafana',
				'preemdesk.meta': 'Métriques',
				'preemdesk.severity': 'critique',
				'preemdesk.frame': 'false',
				'preemdesk.api': 'grafana',
				'preemdesk.api.url': 'http://grafana:3000'
			}
		},
		{
			Id: 'c2',
			Names: ['/hidden'],
			State: 'exited',
			Status: 'Exited (1) 5 minutes ago',
			Labels: {
				'preemdesk.name': 'Hidden',
				'preemdesk.href': 'https://hidden.example.org',
				'preemdesk.ignore': 'true',
				'preemdesk.api': 'sonarr'
			}
		},
		{
			Id: 'c3',
			Names: ['/bad-icon'],
			State: 'running',
			Status: 'Up 1 hour',
			Labels: {
				'preemdesk.name': 'Custom',
				'preemdesk.href': 'http://custom.local:8080',
				'preemdesk.icon': 'nonexistent-logo',
				'preemdesk.severity': 'info',
				'preemdesk.frame': 'true'
			}
		}
	];
	const mapped = mapContainers(containers);
	assert.deepEqual(
		mapped.list.map((c) => c.name),
		['grafana', 'bad-icon']
	);
	assert.equal(mapped.failing.length, 0);
	assert.deepEqual(mapped.services, [
		{
			group: 'Monitoring',
			item: {
				name: 'Grafana',
				href: 'https://grafana.example.org',
				container: 'grafana',
				icon: 'grafana',
				meta: 'Métriques',
				severity: 'critical',
				frame: false
			}
		},
		{
			group: 'Docker',
			item: {
				name: 'Custom',
				href: 'http://custom.local:8080',
				container: 'bad-icon',
				severity: 'info',
				frame: true
			}
		}
	]);
	assert.deepEqual(mapped.discoveredSources, [
		{
			container: 'grafana',
			kind: 'grafana',
			name: 'Grafana',
			url: 'http://grafana:3000',
			href: 'https://grafana.example.org'
		}
	]);
});

test('zoom du flux : les services d’une machine, leurs débits par Caddy ou par leur conteneur', () => {
	const { rows, more } = machineRows({
		ip: '192.0.2.10',
		dockerIp: '192.0.2.10',
		items: [
			{ name: 'Sonarr', href: 'https://sonarr.example.org', ping: 'http://sonarr:8989' },
			{ name: 'qBittorrent', href: 'https://qbit.example.org', ping: 'http://gluetun:8080' },
			{ name: 'Ailleurs', href: 'https://autre.example.org', ping: 'http://192.0.2.99:80' }
		],
		containers: [
			{ name: 'sonarr', state: 'running' },
			{ name: 'gluetun', state: 'running', gateway: true },
			{ name: 'radarr', state: 'running' },
			{ name: 'vieux', state: 'stopped' }
		],
		tunnels: [{ name: 'gluetun', clients: [] }],
		resolve: () => '',
		measures: {
			'caddy.host.sonarr.example.org': 1000,
			'caddy.host.sonarr.example.org.sent': 100,
			'docker.radarr.down': 50,
			'docker.radarr.up': 5,
			'docker.gluetun.down': 9000,
			'docker.gluetun.up': 300
		}
	});
	assert.equal(more, 0);
	assert.deepEqual(
		rows.map((row) => [row.name, row.web, row.docker, row.via, row.rateIn, row.rateOut]),
		[
			['gluetun', false, true, '', 9000, 300],
			['Sonarr', true, true, '', 100, 900],
			['radarr', false, true, '', 50, 5],
			// Joint par l'adresse du tunnel : son trafic est dans celui du tunnel.
			['qBittorrent', false, true, 'gluetun', null, null]
		]
	);
	// Posé sur l'hôte lui-même (Glances sur Proxmox) : ni conteneur ni mesure.
	const host = machineRows({
		ip: '192.0.2.7',
		dockerIp: '192.0.2.10',
		items: [{ name: 'Glances', href: 'http://192.0.2.7:61208' }],
		containers: [{ name: 'glances-pas-ici', state: 'running' }],
		resolve: (url) => (String(url).includes('192.0.2.7') ? '192.0.2.7' : ''),
		measures: {}
	});
	assert.deepEqual(
		host.rows.map((row) => [row.name, row.docker, row.rateIn]),
		[['Glances', false, null]]
	);
});

test('Invités : plusieurs hyperviseurs dans une carte, chacun sous son hôte', () => {
	/** @param {any} value @returns {PromiseSettledResult<any>} */
	const ok = (value) => ({ status: 'fulfilled', value });
	const merged = mergeGuests(
		[
			ok({ href: 'https://a:8006', guests: [{ id: '100', name: 'haos' }] }),
			ok({ href: 'https://b:8006', guests: [{ id: '100', name: 'jeux' }] }),
			{ status: 'rejected', reason: new Error('injoignable') }
		],
		['pve-a', 'pve-b', 'pve-c']
	);
	assert.equal(merged.source, 'pve-a + pve-b + pve-c');
	assert.deepEqual(merged.hosts, ['pve-a', 'pve-b']);
	assert.deepEqual(merged.offline, ['pve-c']);
	// Deux invités 100 : chacun garde son hôte et l'interface qui l'ouvre.
	assert.deepEqual(
		merged.guests.map((/** @type {any} */ g) => [g.host, g.id, g.href]),
		[
			['pve-a', '100', 'https://a:8006'],
			['pve-b', '100', 'https://b:8006']
		]
	);
	// Toutes injoignables : la carte passe hors ligne.
	assert.throws(
		() => mergeGuests([{ status: 'rejected', reason: new Error('x') }], ['pve-a']),
		/x/
	);
});

test('Frigate : le flux go2rtc de la vignette (sous-flux) et de la lightbox (principal)', () => {
	const streams = ['porte', 'porte_sub', 'jardin'];
	const config = { live: { streams: { 'Flux principal': 'porte' } } };
	assert.equal(pickStream('porte', config, streams, 'sub'), 'porte_sub');
	assert.equal(pickStream('porte', config, streams, 'main'), 'porte');
	// Sans sous-flux, la vignette prend le principal ; sans go2rtc pour elle, rien.
	assert.equal(pickStream('jardin', {}, streams, 'sub'), 'jardin');
	assert.equal(pickStream('garage', {}, streams, 'main'), null);
});

test('Frigate : les détections de la lightbox, avec leur instantané et leur clip', () => {
	const events = [
		{
			id: '1.5-ab',
			camera: 'porte',
			label: 'person',
			start_time: 100,
			has_snapshot: true,
			has_clip: false
		},
		{ id: '../x', camera: 'jardin', label: 'cat', start_time: 90 }
	];
	const { cams } = mapCameras(['porte'], events, { now: 120 });
	assert.deepEqual(cams[0].events, [
		{ id: '1.5-ab', label: 'person', at: 100000, snapshot: true, clip: false }
	]);
	assert.equal(EVENT_ID.test('1795385511.350056-1hvwqe'), true);
	assert.equal(EVENT_ID.test('../etc/passwd'), false);
});

test('Emby : même lecture que Jellyfin, marquée emby, son journal et ses utilisateurs en { Items }', async () => {
	const sessions = [
		{ Id: 's1', UserName: 'ana', NowPlayingItem: { Name: 'Film', RunTimeTicks: 100 } }
	];
	const [stream] = mapJellyfinSessions(sessions, 'salon', 'emby');
	assert.equal(stream.id, 'emby:salon:s1');
	assert.equal(stream.source, 'emby');
	/** @type {string[]} */
	const asked = [];
	const json = async (/** @type {string} */ url, /** @type {any} */ options) => {
		asked.push(`${options.label} ${JSON.stringify(options.headers)}`);
		if (url.includes('ActivityLog'))
			return {
				Items: [{ Type: 'playback.stop', ItemId: 'i1', UserId: 'u1', Date: '2026-11-23T10:00:00Z' }]
			};
		if (url.includes('/Items?')) return { Items: [{ Id: 'i1', Name: 'Film' }] };
		return { Items: [{ Id: 'u1', Name: 'ana' }] };
	};
	const emby = createJellyfin(
		'emby',
		{ url: 'http://192.0.2.9:8096', key: 'k' },
		json,
		/** @type {any} */ (null),
		'emby'
	);
	const [seen] = await emby.history(3);
	assert.deepEqual([seen.title, seen.user, seen.source], ['Film', 'ana', 'emby']);
	assert.equal(asked[0], 'Emby {"X-Emby-Token":"k"}');
});

test('Stockage : plusieurs machines dans une carte, chaque volume et disque sous son hôte', () => {
	/** @param {any} value @returns {PromiseSettledResult<any>} */
	const ok = (value) => ({ status: 'fulfilled', value });
	const merged = mergeStorage(
		[
			ok({ note: 'trim', volumes: [{ name: 'local' }], disks: [{ name: 'sda' }] }),
			ok({ volumes: [{ name: 'local' }], disks: null }),
			{ status: 'rejected', reason: new Error('injoignable') }
		],
		['pve-a', 'pve-b', 'nas']
	);
	assert.deepEqual(merged.offline, ['nas']);
	assert.deepEqual(merged.notes, { 'pve-a': 'trim', 'pve-b': '' });
	assert.deepEqual(
		merged.volumes.map((/** @type {any} */ v) => `${v.host}/${v.name}`),
		['pve-a/local', 'pve-b/local']
	);
	assert.deepEqual(
		merged.disks.map((/** @type {any} */ d) => `${d.host}/${d.name}`),
		['pve-a/sda']
	);
});

test('Cluster Proxmox : quorum, votes, HA et migrations en lecture seule', async () => {
	const { mapCluster } = await import('#lib/providers/proxmox.js');
	assert.equal(mapCluster([{ type: 'node', name: 'pve', online: 1 }]), null);

	const cluster = mapCluster(
		[
			{ type: 'cluster', name: 'homelab', quorate: 1, nodes: 3 },
			{ type: 'node', name: 'pve-1', online: 1 },
			{ type: 'node', name: 'pve-2', online: 1 },
			{ type: 'node', name: 'pve-3', online: 0 }
		],
		[
			{ type: 'service', sid: 'vm:104', node: 'pve-1', state: 'started' },
			{ type: 'service', sid: 'ct:201', node: 'pve-2', state: 'migrate' }
		],
		[
			{ node: 'pve-1', status: 'online', cpu: 0.24, mem: 8e9, maxmem: 16e9, uptime: 86400 },
			{ node: 'pve-2', status: 'online', cpu: 0.12, mem: 4e9, maxmem: 16e9, uptime: 86400 },
			{ node: 'pve-3', status: 'offline' }
		],
		[
			{ node: 'pve-1', vmid: 104, type: 'qemu', name: 'haos', status: 'running' },
			{ node: 'pve-2', vmid: 201, type: 'lxc', name: 'dns', status: 'running' }
		],
		[{ upid: 'UPID:pve-2:1', type: 'vzmigrate', id: '201', node: 'pve-2' }]
	);
	assert.ok(cluster);
	assert.equal(cluster.name, 'HOMELAB');
	assert.equal(cluster.quorate, true);
	assert.equal(cluster.votes, 2);
	assert.equal(cluster.expected, 3);
	assert.equal(cluster.haTotal, 2);
	assert.equal(cluster.haOk, 1);
	assert.equal(cluster.migrations.length, 1);
	assert.equal(cluster.migrations[0].guest, 'dns');
	assert.equal(cluster.nodes[0].ha[0].name, 'haos');
	assert.equal(cluster.nodes[2].online, false);
});

test('Hyperviseurs multi-sources : baie rack, dédoublonnage cluster et machines hors ligne', () => {
	/** @param {any} value @returns {PromiseSettledResult<any>} */
	const ok = (value) => ({ status: 'fulfilled', value });
	const cluster = {
		name: 'HOMELAB',
		quorate: true,
		votes: 2,
		expected: 2,
		haTotal: 1,
		haOk: 1,
		migrations: [],
		nodes: [
			{ id: 'homelab:pve-1', name: 'PVE-1', node: 'pve-1', online: true, cpu: 20, ram: 50, ha: [] },
			{ id: 'homelab:pve-2', name: 'PVE-2', node: 'pve-2', online: true, cpu: 10, ram: 30, ha: [] }
		]
	};
	const merged = mergeNodes(
		[
			ok({
				name: 'PVE-1',
				spec: 'Proxmox VE 8.3',
				cpu: 20,
				ram: 50,
				metrics: [{ label: 'cpu temp', value: '54 °C' }],
				cluster
			}),
			ok({
				name: 'PVE-2',
				spec: 'Proxmox VE 8.3',
				cpu: 10,
				ram: 30,
				metrics: [{ label: 'cpu temp', value: '48 °C' }],
				cluster
			}),
			ok({
				name: 'UNRAID',
				spec: 'Unraid',
				cpu: 30,
				ram: 40,
				metrics: [{ label: 'cpu temp', value: '41 °C' }]
			}),
			{ status: 'rejected', reason: new Error('timeout') }
		],
		['pve-1', 'pve-2', 'unraid', 'glances']
	);
	assert.equal(merged.multi, true);
	assert.equal(merged.clusters.length, 1);
	assert.equal(merged.nodes.length, 4);
	assert.equal(merged.onlineCount, 3);
	assert.equal(merged.totalCount, 4);
	assert.equal(merged.cpu, 20);
	assert.equal(merged.tempMax, 54);
	assert.deepEqual(merged.offline, ['glances']);
	assert.equal(merged.nodes.find((/** @type {any} */ n) => n.id === 'glances')?.status, 'down');
	assert.equal(merged.downCount, 1);

	const quiet = mergeNodes(
		[
			ok({ name: 'UNRAID', spec: 'Unraid', cpu: 30, ram: 40, metrics: [] }),
			{ status: 'rejected', reason: new Error('timeout') }
		],
		['unraid', 'pve-n100'],
		{ off: ['pve-n100'] }
	);
	assert.equal(quiet.nodes.find((/** @type {any} */ n) => n.id === 'pve-n100')?.status, 'off');
	assert.equal(quiet.downCount, 0);
	assert.equal(quiet.offCount, 1);
});
