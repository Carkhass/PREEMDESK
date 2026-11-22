import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jellyfinBandwidth } from '#lib/providers/jellyfin.js';
import { mergeNowPlaying } from '#lib/providers/media.js';
import { diffGraph, discoverGraph } from '#lib/providers/graph.js';

test('Jellyfin : le débit des flux, local ou distant d’après l’adresse du lecteur', () => {
	const bandwidth = jellyfinBandwidth([
		// Transcodé vers un téléphone dehors : le débit du transcodage.
		{
			NowPlayingItem: { MediaStreams: [{ BitRate: 9_000_000 }] },
			TranscodingInfo: { Bitrate: 4_000_000 },
			RemoteEndPoint: '203.0.113.7'
		},
		// Lu tel quel dans le salon : la somme des pistes.
		{
			NowPlayingItem: { MediaStreams: [{ BitRate: 8_000_000 }, { BitRate: 640_000 }] },
			RemoteEndPoint: '::ffff:10.0.0.42'
		},
		{ NowPlayingItem: { MediaStreams: [{ BitRate: 1_000_000 }] }, PlayState: { IsPaused: true } },
		{ DeviceName: 'rien en cours' }
	]);
	assert.deepEqual(bandwidth, { lan: 1_080_000, wan: 500_000 });
	assert.deepEqual(jellyfinBandwidth([]), { lan: 0, wan: 0 });
});

test('lecture : le débit de chaque lecteur, et leur somme', () => {
	const merged = mergeNowPlaying(
		[
			{ source: 'tautulli', streams: [], bandwidth: { lan: 0, wan: 500 } },
			{ source: 'jellyfin', streams: [], bandwidth: { lan: 200, wan: 100 } }
		],
		[],
		5
	);
	assert.deepEqual(merged.bandwidth, { lan: 200, wan: 600 });
	assert.deepEqual(merged.bandwidthBy, {
		tautulli: { lan: 0, wan: 500 },
		jellyfin: { lan: 200, wan: 100 }
	});
});

test('détection : les flux d’un lecteur vont à sa machine, depuis la maison et depuis Internet', () => {
	const base = {
		guests: [
			{ id: '101', name: 'plex' },
			{ id: '102', name: 'docker' }
		],
		addresses: { 101: '10.0.0.60', 102: '10.0.0.50' }
	};
	const found = discoverGraph({
		...base,
		players: [
			{ name: 'Plex', metric: 'plex', ip: '10.0.0.60' },
			{ name: 'Jellyfin', metric: 'jellyfin', ip: '10.0.0.50' },
			{ name: 'Ailleurs', metric: 'jellyfin', ip: '10.0.0.99' }
		]
	});
	assert.deepEqual(
		found.nodes.map((node) => node.id),
		['internet', 'home']
	);
	assert.deepEqual(
		found.links.map((link) => `${link.from}>${link.to} ${link.metric}`),
		[
			'home>101 plex.lan',
			'internet>101 plex.wan',
			'home>102 jellyfin.lan',
			'internet>102 jellyfin.wan'
		]
	);

	// Sur la même machine : un trait par nature, qui additionne les deux lecteurs.
	const shared = discoverGraph({
		...base,
		players: [
			{ name: 'Plex', metric: 'plex', ip: '10.0.0.60' },
			{ name: 'Jellyfin', metric: 'jellyfin', ip: '10.0.0.60' }
		]
	});
	assert.deepEqual(
		shared.links.map((link) => `${link.from}>${link.to} ${link.metric} ${link.label}`),
		['home>101 media.lan lecture locale', 'internet>101 media.wan lecture distante']
	);

	// Un lien local déjà déclaré n'est pas reproposé ; le distant, si.
	const proposal = diffGraph(
		{
			nodes: [
				{ id: 'internet', kind: 'internet', name: 'INTERNET' },
				{ id: 'home', kind: 'clients', name: 'MAISON' }
			],
			links: [{ from: 'home', to: '101', kind: 'http', label: 'plex direct', metric: 'plex.lan' }]
		},
		discoverGraph({ ...base, players: [{ name: 'Plex', metric: 'plex', ip: '10.0.0.60' }] })
	);
	assert.deepEqual(
		proposal.links.map((link) => `${link.from}>${link.to} ${link.metric}`),
		['internet>101 plex.wan']
	);
});

test('flux : les paquets suivent les octets, pas le sens du lien', async () => {
	const { buildGraph } = await import('#lib/providers/graph.js');
	const graph = {
		nodes: [
			{ id: 'internet', kind: 'internet', name: 'INTERNET' },
			{ id: 'home', kind: 'clients', name: 'MAISON' },
			{ id: 'proxy', kind: 'proxy', name: 'CADDY' },
			{ id: 'plex', kind: 'host', name: 'PLEX' },
			{ id: 'vpn', kind: 'vpn', name: 'VPN' }
		],
		links: [
			{ from: 'internet', to: 'plex', kind: 'https', metric: 'plex.wan' },
			{ from: 'home', to: 'proxy', kind: 'https', metric: 'caddy.total' },
			{ from: 'vpn', to: 'internet', kind: 'vpn', metric: 'docker.gluetun.up' }
		]
	};
	const measures = {
		'plex.wan': 500_000,
		'caddy.total': 9000,
		'caddy.total.sent': 1000,
		'docker.gluetun.up': 300
	};
	const [plex, caddy, vpn] = buildGraph(graph, { measures }).links;
	// Le lecteur envoie : tout revient vers les clients, le trait garde son débit.
	assert.deepEqual([plex.rate, plex.forward, plex.back], [500_000, 0, 500_000]);
	// Caddy : les requêtes à l'aller, les réponses au retour.
	assert.deepEqual([caddy.rate, caddy.forward, caddy.back], [9000, 1000, 8000]);
	// Un lien déjà déclaré dans le sens des données ne change pas.
	assert.equal(vpn.forward, undefined);
	// Requêtes pas encore mesurées : un seul sens, comme avant.
	const [, early] = buildGraph(graph, { measures: { 'caddy.total': 9000 } }).links;
	assert.equal(early.forward, undefined);
});

test('topologie : la box entre Internet et la maison, sa ligne mesurée dans les deux sens', () => {
	const found = discoverGraph({ box: { name: 'FREEBOX', ip: '' }, gateway: '192.0.2.1' });
	assert.deepEqual(
		found.nodes.map((node) => [node.id, node.name, node.ip]),
		[
			['internet', 'INTERNET', undefined],
			['router', 'FREEBOX', '192.0.2.1']
		]
	);
	assert.deepEqual(
		found.links.map((link) => [link.from, link.to, link.metric]),
		[
			['internet', 'router', 'router.down'],
			['router', 'internet', 'router.up']
		]
	);
	// Sans source de box : la passerelle seule, sans ligne.
	const plain = discoverGraph({ gateway: '192.0.2.1' });
	assert.deepEqual(
		plain.nodes.map((node) => node.name),
		['ROUTEUR']
	);
	assert.equal(plain.links.length, 0);
});
