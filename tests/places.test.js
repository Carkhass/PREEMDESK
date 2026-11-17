import { test } from 'node:test';
import assert from 'node:assert/strict';
import { containerOfUrl, dockerHostIp, hostOfUrl, placeResolver } from '#lib/providers/places.js';
import { groupByManager } from '#lib/providers/managers.js';
import { discoverGraph } from '#lib/providers/graph.js';
import { machinesOf, promptHost } from '#lib/terminal/machines.js';

const containers = [
	{ name: 'seerr', state: 'running' },
	{ name: 'calibre-web', state: 'running' },
	{ name: 'gluetun', state: 'running', gateway: true },
	{ name: 'caddy', state: 'running' },
	{ name: 'yahnfit_pocketbase', state: 'running' }
];

test('adresses : un nom de conteneur se reconnaît, pas une IP ni un domaine', () => {
	assert.equal(hostOfUrl('http://Seerr:5055/api'), 'seerr');
	assert.equal(hostOfUrl('10.0.0.21:8083'), '10.0.0.21');
	assert.equal(hostOfUrl('http://[::1]:80'), '::1');
	assert.equal(hostOfUrl(undefined), '');
	assert.equal(containerOfUrl('http://seerr:5055', containers)?.name, 'seerr');
	assert.equal(containerOfUrl('seerr:5055', containers)?.name, 'seerr', 'upstream de Caddy');
	assert.equal(
		containerOfUrl('http://yahnfit_pocketbase:8090', containers)?.name,
		'yahnfit_pocketbase'
	);
	assert.equal(containerOfUrl('https://seerr.example.org', containers), undefined);
	assert.equal(containerOfUrl('http://10.0.0.21:5055', containers), undefined);
	assert.equal(containerOfUrl('http://inconnu:80', containers), undefined);
	assert.equal(containerOfUrl('http://seerr:5055', null), undefined);
});

test('adresses : l’hôte Docker, par l’adresse de Portainer ou par son nom chez Proxmox', () => {
	const guests = [
		{ id: '101', name: 'plex' },
		{ id: '102', name: 'Docker-Frigate' }
	];
	const addresses = { 101: '10.0.0.60', 102: '10.0.0.50' };
	const hosts = [{ name: 'docker-frigate' }];
	// Joint par IP : l'adresse le dit.
	assert.equal(
		dockerHostIp({ portainerUrl: 'https://10.0.0.20:9443', hosts, guests, addresses }),
		'10.0.0.20'
	);
	// Joint par son nom de conteneur : l'invité qui porte le nom de l'hôte Docker.
	assert.equal(
		dockerHostIp({ portainerUrl: 'https://portainer:9443', hosts, guests, addresses }),
		'10.0.0.50'
	);
	assert.equal(dockerHostIp({ portainerUrl: 'https://portainer:9443', hosts, guests }), '');
	assert.equal(dockerHostIp({ portainerUrl: 'https://portainer:9443', guests, addresses }), '');
	assert.equal(dockerHostIp({}), '');
});

test('adresses : l’IP derrière une adresse, nom de conteneur compris', () => {
	const resolve = placeResolver({ dockerIp: '10.0.0.50', containers });
	assert.equal(resolve('http://10.0.0.11:8006'), '10.0.0.11');
	assert.equal(resolve('10.0.0.11:8006'), '10.0.0.11');
	assert.equal(resolve('http://seerr:5055'), '10.0.0.50');
	assert.equal(resolve('gluetun:9696'), '10.0.0.50');
	assert.equal(resolve('https://seerr.example.org'), '', 'le reverse proxy ne dit pas où');
	assert.equal(resolve('http://inconnu:80'), '');
	assert.equal(placeResolver({ containers })('http://seerr:5055'), '', 'hôte inconnu');
});

test('gestionnaires : un service joint par nom de conteneur se range sous Portainer', () => {
	/** @param {string} name */
	const service = (name) => ({ name, state: 'up', meta: '1 ms' });
	const { managers } = groupByManager({
		services: [
			service('Overseerr'),
			service('Calibre'),
			service('Indexeur'),
			service('Site'),
			service('Ancien')
		],
		items: [
			{ name: 'Overseerr', href: 'https://overseerr.example.org', ping: 'http://seerr:5055' },
			{ name: 'Calibre', href: 'https://calibre.example.org', ping: 'http://calibre-web:8083' },
			// Derrière le tunnel : dans Docker, sans être gluetun lui-même.
			{ name: 'Indexeur', href: 'https://idx.example.org', ping: 'http://gluetun:9696' },
			{ name: 'Site', href: 'https://site.example.org' },
			// IP et port publié : le mode d'avant marche toujours.
			{ name: 'Ancien', ping: 'http://10.0.0.20:8080', href: 'https://a.example.org' }
		],
		containers: [...containers, { name: 'ancien-conteneur', state: 'running', ports: [8080] }],
		dockerIp: '10.0.0.20'
	});
	const docker = managers.find((m) => m.id === 'portainer');
	assert.deepEqual(docker?.services, ['Overseerr', 'Calibre', 'Indexeur', 'Ancien']);
	assert.deepEqual(
		docker?.dots.map((dot) => dot.name),
		['gluetun', 'caddy', 'yahnfit_pocketbase'],
		'seerr, calibre-web et ancien-conteneur ne s’affichent plus à part'
	);
	assert.deepEqual(managers.find((m) => m.id === 'other')?.services, ['Site']);
});

test('graphe : Caddy dans un conteneur, et des routes par nom de conteneur', () => {
	const resolve = placeResolver({ dockerIp: '10.0.0.50', containers });
	const found = discoverGraph({
		guests: [
			{ id: '100', name: 'haos' },
			{ id: '102', name: 'docker' }
		],
		addresses: { 100: '10.0.0.30', 102: '10.0.0.50' },
		tunnel: {
			name: 'CF',
			services: ['http://seerr:5055', 'http://calibre-web:8083', 'http://caddy:80']
		},
		caddy: {
			ip: '10.0.0.50',
			container: 'caddy',
			upstreams: ['seerr:5055', '10.0.0.30:8123', 'gluetun:9865']
		},
		resolve
	});
	assert.deepEqual(
		found.nodes.find((n) => n.id === 'proxy'),
		{ id: 'proxy', kind: 'proxy', name: 'CADDY', label: 'Docker', status: 'container:caddy' },
		'un conteneur, pas l’invité qui l’héberge'
	);
	const links = found.links.map((l) => `${l.from}>${l.to}${l.label ? ` ${l.label}` : ''}`);
	assert.ok(links.includes('proxy>102'), 'les conteneurs voisins restent une cible');
	assert.ok(links.includes('proxy>100'));
	assert.ok(links.includes('tunnel>102 2 routes'), 'le tunnel va droit aux conteneurs');
	assert.ok(links.includes('tunnel>proxy 1 route'), 'sauf la route qui nomme Caddy');
});

test('terminal : Portainer joint par son nom de conteneur désigne l’hôte Docker', () => {
	const providers = {
		proxmox: { url: 'https://10.0.0.11:8006', node: 'pve' },
		portainer: { url: 'https://portainer:9443' }
	};
	assert.deepEqual(
		machinesOf(providers, { dockerHost: '10.0.0.50' }).map((m) => m.command),
		['ssh root@10.0.0.11', 'ssh root@10.0.0.50']
	);
	// Sans l'IP de l'hôte, pas de bouton plutôt qu'un `ssh root@portainer` qui viserait le conteneur.
	assert.deepEqual(
		machinesOf(providers).map((m) => m.command),
		['ssh root@10.0.0.11']
	);
	// Joint par IP : rien ne change.
	assert.deepEqual(
		machinesOf({ portainer: { url: 'https://10.0.0.20:9443' } }, { dockerHost: '10.0.0.50' }).map(
			(m) => m.command
		),
		['ssh root@10.0.0.20']
	);
});

test('invite du journal : le nœud Proxmox, quel que soit le nom de la source, sinon le titre', () => {
	assert.equal(
		promptHost({ providers: { 'pve-garage': { kind: 'proxmox', node: 'pve-dell' } } }),
		'pve-dell'
	);
	assert.equal(promptHost({ title: 'MY//HOMELAB', providers: { unraid: {} } }), 'my-homelab');
	assert.equal(promptHost({ title: 'Ça déménage !' }), 'ca-demenage');
	assert.equal(promptHost({}), 'homelab');
});
