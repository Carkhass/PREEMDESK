import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	createTrueNAS,
	mapTrueNASGuests,
	mapTrueNASNode,
	mapTrueNASStorage
} from '#lib/providers/truenas.js';
import { socketUrl } from '#lib/providers/truenas-rpc.server.js';

const GIB = 1024 ** 3;
/** Une machine telle que le middleware de TrueNAS 25.10 la décrit (champs lus dans son code). */
const DATA = {
	info: {
		hostname: 'coffre',
		version: '25.10.1',
		physmem: 32 * GIB,
		cores: 8,
		physical_cores: 4,
		uptime_seconds: 3 * 86400 + 2 * 3600
	},
	realtime: {
		cpu: {
			cpu: { usage: 12.4, temp: 48 },
			cpu1: { usage: 30, temp: 47 },
			cpu0: { usage: 5, temp: 48 }
		},
		memory: {
			physical_memory_total: 32 * GIB,
			physical_memory_available: 8 * GIB,
			arc_size: 16 * GIB
		},
		interfaces: {
			eno2: { link_state: 'LINK_STATE_DOWN', received_bytes_rate: 0, sent_bytes_rate: 0 },
			eno1: { link_state: 'LINK_STATE_UP', received_bytes_rate: 2048, sent_bytes_rate: 1024 }
		}
	},
	pools: [
		{ name: 'tank', status: 'ONLINE', healthy: true, size: 10 * GIB, allocated: 4 * GIB },
		{ name: 'flash', status: 'DEGRADED', healthy: false, size: 2 * GIB, allocated: 1 * GIB }
	],
	temps: { sdb: 41, sda: { temperature: 52 } },
	apps: [
		{ name: 'jellyfin', state: 'RUNNING' },
		{ name: 'immich', state: 'STOPPED' }
	],
	vms: [{ name: 'debian', status: { state: 'RUNNING' } }]
};

test('TrueNAS : la carte Hyperviseur', () => {
	const node = mapTrueNASNode(DATA);
	assert.equal(node.name, 'COFFRE');
	assert.equal(node.spec, 'TrueNAS 25.10.1 · 4c/8t · 32 Go');
	assert.equal(node.uptime, '3j 02h');
	assert.equal(node.cpu, 12);
	// Services : 32 − 8 libres − 16 d'ARC = 8 Go, soit 25 %, comme le tableau de bord de TrueNAS.
	assert.equal(node.ram, 25);
	assert.deepEqual(node.cores, [5, 30]);
	assert.equal(node.ramParts?.[1].name, 'cache ZFS');
	assert.equal(node.metrics[0].value, '48 °C');
	assert.deepEqual(
		node.disks.map((disk) => [disk.label, disk.value, disk.warn]),
		[
			['sda', '52 °C', true],
			['sdb', '41 °C', false]
		]
	);
	assert.equal(node.net, '↓ 2.0 Ko/s · ↑ 1.0 Ko/s');
	assert.equal(node.pressure, '2 pools · 1 en défaut');
});

test('TrueNAS : un pool en défaut porte son problème, pour l’alerte critique', () => {
	const storage = mapTrueNASStorage(DATA);
	assert.equal(storage.note, '2 pools · 1 en défaut');
	assert.equal(storage.volumes[0].pct, 40);
	assert.equal(storage.volumes[0].problem, undefined);
	assert.equal(storage.volumes[1].problem, 'degraded');
	assert.match(storage.volumes[1].value, /^degraded · /);
});

test('TrueNAS : les VM puis les applications', () => {
	const { guests } = mapTrueNASGuests(DATA, 'https://nas');
	assert.deepEqual(
		guests.map((guest) => [guest.kind, guest.name, guest.status]),
		[
			['VM', 'debian', 'running'],
			['App', 'jellyfin', 'running'],
			['App', 'immich', 'stopped']
		]
	);
});

test('TrueNAS : sans réponse, rien ne casse', () => {
	const node = mapTrueNASNode({});
	assert.equal(node.cpu, 0);
	assert.equal(node.uptime, '—');
	assert.deepEqual(node.metrics, []);
	assert.equal(mapTrueNASStorage({}).volumes.length, 0);
});

test('TrueNAS : une lecture pour trois cartes, et le relevé de fond', async () => {
	/** @type {string[]} */
	const calls = [];
	const client = createTrueNAS(
		{ url: 'https://nas' },
		{
			call: async (method) => {
				calls.push(method);
				return {
					'system.info': DATA.info,
					'pool.query': DATA.pools,
					'disk.temperatures': DATA.temps,
					'app.query': DATA.apps,
					'vm.query': DATA.vms
				}[method];
			},
			realtime: async () => DATA.realtime
		}
	);
	await Promise.all([client.node(), client.storage(), client.guests()]);
	assert.equal(calls.length, 5);
	assert.deepEqual(await client.sample(), { cpu: 12.4, ram: 25, cores: [5, 30] });
});

test('TrueNAS : l’adresse du WebSocket', () => {
	assert.equal(socketUrl('https://nas.lan/'), 'wss://nas.lan/api/current');
});

test('TrueNAS : connexion, clé, abonnement et mesure du moment, sur un faux serveur', async () => {
	const { WebSocketServer } = await import('ws');
	const { truenasLink } = await import('#lib/providers/truenas-rpc.server.js');
	const server = new WebSocketServer({ port: 0 });
	/** @type {string[]} */
	const seen = [];
	server.on('connection', (socket) => {
		socket.on('message', (raw) => {
			const { id, method, params } = JSON.parse(String(raw));
			seen.push(method);
			const reply = (/** @type {any} */ result) =>
				socket.send(JSON.stringify({ jsonrpc: '2.0', id, result }));
			if (method === 'auth.login_with_api_key') reply(params[0] === 'bonne-clé');
			else if (method === 'core.subscribe') {
				reply('abonné');
				socket.send(
					JSON.stringify({
						jsonrpc: '2.0',
						method: 'collection_update',
						params: { msg: 'added', collection: 'reporting.realtime', fields: DATA.realtime }
					})
				);
			} else if (method === 'system.info') reply(DATA.info);
			else socket.send(JSON.stringify({ jsonrpc: '2.0', id, error: { message: 'inconnue' } }));
		});
	});
	await new Promise((resolve) => server.once('listening', resolve));
	const url = `http://127.0.0.1:${/** @type {any} */ (server.address()).port}`;
	try {
		const link = truenasLink({ url, key: 'bonne-clé' });
		assert.equal((await link.call('system.info')).hostname, 'coffre');
		assert.equal((await link.realtime()).cpu.cpu.usage, 12.4);
		await assert.rejects(link.call('pool.query'), /TrueNAS : inconnue/);
		// Une seule connexion pour tout : une connexion, un abonnement.
		assert.deepEqual(seen.slice(0, 2), ['auth.login_with_api_key', 'core.subscribe']);
		await assert.rejects(truenasLink({ url, key: 'mauvaise' }).call('system.info'), /clé refusée/);
	} finally {
		for (const client of server.clients) client.terminate();
		server.close();
	}
});
