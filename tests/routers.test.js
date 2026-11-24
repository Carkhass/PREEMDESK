import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	createRouter,
	mapOpenwrt,
	mapOpnsense,
	mapUnifi,
	rateFrom
} from '#lib/providers/routers.js';
import { routerAlerts } from '#lib/providers/freebox.js';

test('Routeurs : le débit se calcule entre deux relevés, un compteur remis à zéro ne donne rien', () => {
	assert.deepEqual(rateFrom(null, { at: 1000, rx: 10, tx: 10 }), { down: null, up: null });
	assert.deepEqual(rateFrom({ at: 0, rx: 0, tx: 1000 }, { at: 2000, rx: 4000, tx: 3000 }), {
		down: 2000,
		up: 1000
	});
	assert.deepEqual(rateFrom({ at: 0, rx: 9000, tx: 0 }, { at: 1000, rx: 10, tx: 500 }), {
		down: null,
		up: 500
	});
});

test('OPNsense : passerelles, appareils de la table ARP, température', () => {
	const router = mapOpnsense({
		gateways: { items: [{ name: 'WAN_DHCP', status_translated: 'Online' }] },
		traffic: { interfaces: { wan: { 'bytes received': '100', 'bytes transmitted': '50' } } },
		arp: [
			{ ip: '192.0.2.20', hostname: 'nas' },
			{ ip: '192.0.2.21', hostname: '' }
		],
		temps: [{ device: 'cpu0', temperature: '47.1' }],
		rate: { down: 1000, up: 200 }
	});
	assert.equal(router.state, 'up');
	assert.deepEqual(router.devices?.names, ['192.0.2.21', 'nas']);
	assert.equal(router.box.temp, 47);
	const down = mapOpnsense({
		gateways: { items: [{ status_translated: 'Offline', status: 'down' }] },
		traffic: null,
		arp: null,
		temps: null,
		rate: { down: null, up: null }
	});
	assert.equal(down.state, 'down');
	assert.equal(
		routerAlerts({ ...down }, 'OPNsense')[0].title,
		'OPNsense : connexion Internet coupée'
	);
});

test('UniFi : stat/health donne la ligne, le débit et les appareils', () => {
	const router = mapUnifi({
		data: [
			{
				subsystem: 'wan',
				status: 'ok',
				'rx_bytes-r': 125000,
				'tx_bytes-r': 25000,
				gw_name: 'UCG-Ultra',
				'gw_system-stats': { uptime: '86400' }
			},
			{ subsystem: 'lan', num_user: 12 },
			{ subsystem: 'wlan', num_user: 9, status: 'ok' }
		]
	});
	assert.equal(router.state, 'up');
	assert.deepEqual([router.down, router.up], [125000, 25000]);
	assert.deepEqual([router.devices?.online, router.devices?.wifi], [21, 9]);
	assert.equal(router.box?.model, 'UCG-Ultra');
	assert.equal(router.box?.uptime, 86400);
	assert.equal(mapUnifi({ data: [{ subsystem: 'wan', status: 'error' }] }).state, 'down');
});

test('OpenWrt : une session ubus, rouverte quand elle expire, et la forme de la carte', async () => {
	/** @type {string[]} */
	const calls = [];
	let sessions = 0;
	const json = async (/** @type {string} */ url, /** @type {any} */ options) => {
		const [sid, object, method] = JSON.parse(options.body).params;
		calls.push(`${object}.${method}`);
		if (object === 'session') return { result: [0, { ubus_rpc_session: `s${++sessions}` }] };
		// La première session expire dès le premier appel.
		if (sid === 's1') return { result: [6] };
		if (object === 'network.interface.wan') return { result: [0, { up: true, l3_device: 'eth1' }] };
		if (object === 'network.device')
			return { result: [0, { statistics: { rx_bytes: 1000, tx_bytes: 500 } }] };
		if (object === 'system' && method === 'board')
			return { result: [0, { model: 'GL.iNet GL-MT6000' }] };
		if (object === 'system') return { result: [0, { uptime: 3600 }] };
		if (object === 'luci-rpc')
			return { result: [0, { dhcp_leases: [{ hostname: 'tv' }, { ipaddr: '192.0.2.40' }] }] };
		return { result: [0, { radio0: { up: true, config: { band: '5g' } } }] };
	};
	const read = createRouter('openwrt', { url: 'http://192.0.2.1', login: 'root!x' }, json);
	const router = await read();
	assert.equal(sessions, 2);
	assert.equal(router.state, 'up');
	assert.equal(router.down, null);
	assert.deepEqual(router.devices?.names, ['192.0.2.40', 'tv']);
	assert.deepEqual(router.wifi, { enabled: true, bands: [{ name: '5 GHz', active: true }] });
	assert.equal(router.box?.model, 'GL.iNet GL-MT6000');
	assert.equal(router.history.down.length, 1);
	assert.equal(
		mapOpenwrt({
			wan: { up: false, pending: true },
			board: null,
			info: null,
			leases: null,
			wireless: null,
			rate: { down: null, up: null }
		}).state,
		'going_up'
	);
});
