import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anonymousScene, lanScene } from '#lib/providers/lan.js';

const mac = (/** @type {number} */ n) => `02:00:00:00:00:${n.toString(16).padStart(2, '0')}`;
/** @param {number} n @param {Partial<import('#lib/providers/devices.js').Device>} [over] */
const device = (n, over = {}) => ({
	mac: mac(n),
	name: `appareil ${n}`,
	ip: `192.0.2.${n}`,
	kind: /** @type {const} */ ('computer'),
	link: /** @type {const} */ ('wired'),
	ap: 'box',
	signal: null,
	online: true,
	down: null,
	up: null,
	...over
});
const idOf = (/** @type {string} */ m) => `id-${m.slice(-2)}`;
const boxPort = (
	/** @type {number} */ id,
	/** @type {string[]} */ macs,
	rates = { down: 100, up: 10 }
) => ({
	id,
	label: `LAN ${id}`,
	sfp: false,
	linked: true,
	speed: 1000,
	macs,
	...rates
});

test('scène : un appareil seul sur un port de la box prend son débit, plusieurs font un switch non géré', () => {
	const scene = lanScene(
		{
			devices: [
				device(1),
				device(2),
				device(3),
				device(4, { link: 'wifi', signal: -60, down: 500, up: 20, kind: 'phone' }),
				device(5, { online: false }),
				device(6)
			],
			internet: { state: 'up', down: 1000, up: 100 },
			boxPorts: [
				boxPort(1, [mac(1)], { down: 4000, up: 300 }),
				boxPort(2, [mac(2), mac(3), mac(9)]),
				{ ...boxPort(3, []), linked: false, speed: 0, down: null, up: null }
			],
			wifi: true
		},
		idOf
	);
	const [p1, p2, p3] = scene.box?.ports ?? [];
	assert.deepEqual([p1.kind, p1.device], ['device', 'id-01']);
	assert.deepEqual([p2.kind, p2.behind, p2.count], ['hub', ['id-02', 'id-03'], 3]);
	assert.equal(p3.kind, 'off');
	const byId = Object.fromEntries(scene.devices.map((d) => [d.id, d]));
	// Seul sur son port : le débit du port est le sien ; derrière un switch non géré : rien à lui seul.
	assert.deepEqual(byId['id-01'].place, { type: 'box', port: 'LAN 1' });
	assert.deepEqual([byId['id-01'].down, byId['id-01'].up], [4000, 300]);
	assert.deepEqual(byId['id-02'].place, { type: 'behind', holder: 'box:LAN 2' });
	assert.equal(byId['id-02'].down, null);
	// Wi-Fi : son étoile, son signal, son débit ; câblé hors ligne : débranché ; en ligne sans port vu : inconnu.
	assert.deepEqual(
		[byId['id-04'].star, byId['id-04'].signal, byId['id-04'].down],
		['box', -60, 500]
	);
	assert.equal(byId['id-05'].place, null);
	assert.deepEqual(byId['id-06'].place, { type: 'unknown' });
	assert.deepEqual(scene.stars, [{ id: 'box', kind: 'box', link: null }]);
	assert.deepEqual([scene.online, scene.known], [5, 6]);
	// Ni adresse MAC ni IP dans ce qui part au navigateur.
	const sent = JSON.stringify(scene);
	assert.equal(/02:00:00|192\.0\.2/.test(sent), false);
	assert.deepEqual(
		anonymousScene(scene).devices.map((d) => d.name),
		scene.devices.map(() => '')
	);
});

test('scène : un switch SNMP sous la box, son port vers la box, un appareil par port, le répéteur en liaison', () => {
	const scene = lanScene(
		{
			devices: [
				device(1),
				device(2),
				device(3),
				device(4, { link: 'wifi', ap: 'repeater:x', signal: -50, down: 10, up: 1 }),
				// Le répéteur, appareil Wi-Fi de la box : il devient la liaison entre les étoiles.
				device(5, { link: 'wifi', kind: 'network', signal: -52 }),
				device(7, { ip: '192.0.2.250', kind: 'network' })
			],
			boxPorts: [boxPort(1, [mac(1), mac(2), mac(3), mac(7)], { down: 9000, up: 900 })],
			switches: [
				{
					id: 's0',
					name: 'switch bureau',
					ip: '192.0.2.250',
					ports: [
						{ index: 1, short: '1', state: 'up', speed: 1000, rx: 50, tx: 800 },
						{ index: 2, short: '2', state: 'up', speed: 1000, rx: 5, tx: 7 },
						{ index: 3, short: '3', state: 'down', speed: 0 },
						{ index: 9, short: 'S1', sfp: true, state: 'up', speed: 10000, rx: 1, tx: 2 }
					],
					// Le port 9 voit la box (inconnue de la liste) et le Wi-Fi : c'est sa remontée.
					macs: { 1: [mac(1)], 2: [mac(2), mac(3)], 9: [mac(4), mac(5), mac(99)] }
				}
			]
		},
		idOf
	);
	assert.deepEqual([scene.box?.ports[0].kind, scene.box?.ports[0].switch], ['switch', 's0']);
	const [sw] = scene.switches;
	assert.equal(sw.boxPort, 'LAN 1');
	assert.deepEqual(
		sw.ports.map((p) => [p.name, p.uplink, p.device, p.behind]),
		[
			['1', false, 'id-01', []],
			['2', false, null, ['id-02', 'id-03']],
			['3', false, null, []],
			['S1', true, null, []]
		]
	);
	const byId = Object.fromEntries(scene.devices.map((d) => [d.id, d]));
	assert.deepEqual(byId['id-01'].place, { type: 'switch', switch: 's0', port: '1' });
	// Vu du switch, il envoie 800 o/s à l'appareil : c'est ce que l'appareil reçoit.
	assert.deepEqual([byId['id-01'].down, byId['id-01'].up], [800, 50]);
	assert.deepEqual(byId['id-03'].place, { type: 'behind', holder: 'switch:s0:2' });
	assert.equal(byId['id-04'].star, 'r1');
	// Le répéteur et le switch lui-même ne sont pas des appareils à placer.
	assert.equal(byId['id-05'], undefined);
	assert.equal(byId['id-07'], undefined);
	assert.deepEqual(scene.stars[1], {
		id: 'r1',
		kind: 'repeater',
		link: { signal: -52, wired: false, down: null, up: null }
	});
});

test('scène : un répéteur câblé, vu sur aucun port, relie les étoiles au lieu de rester « port inconnu »', () => {
	const scene = lanScene(
		{
			devices: [
				device(1, { link: 'wifi', ap: 'repeater:x', signal: -60 }),
				device(2, { kind: 'network' }),
				device(3, { link: 'wifi', signal: -50 })
			],
			boxPorts: [boxPort(1, [mac(9)])],
			wifi: true
		},
		idOf
	);
	assert.equal(
		scene.devices.find((d) => d.id === 'id-02'),
		undefined
	);
	assert.deepEqual(scene.stars[1].link, { signal: null, wired: true, down: null, up: null });
});

test('scène : un plot déplié écarte le suivant de la place des noms de ses appareils', async () => {
	const { layoutScene } = await import('#lib/widgets/lan/layout.js');
	const kids = Array.from({ length: 7 }, (_, i) => ({
		id: `k${i}`,
		name: `k${i}`,
		kind: 'server',
		link: 'wired',
		online: true
	}));
	const scene = /** @type {any} */ ({
		devices: [...kids, { id: 'x', name: 'x', kind: 'tv', link: 'wired', online: true }],
		box: {
			ports: [
				{ label: '1', kind: 'hub', behind: kids.map((k) => k.id), count: 7, speed: 1000 },
				{ label: '2', kind: 'device', device: 'x', speed: 1000 }
			]
		},
		switches: [],
		stars: []
	});
	const filters = { wifi: true, wired: true, offline: false, off: {}, open: {} };
	const opened = layoutScene(scene, filters, { limit: 8, picked: null, open: true });
	const last = Math.max(
		...opened.pads.filter((p) => p.k !== null && p.k !== undefined).map((p) => p.x)
	);
	const next = opened.pads.find((p) => p.id === 'x');
	assert.ok(next.x - 50 >= last + 140, 'le plot suivant laisse la place des noms dépliés');
	const closed = layoutScene(scene, filters, {
		limit: 8,
		picked: null,
		open: true,
		unfolded: { 'box:1': false }
	});
	assert.equal(closed.pads.filter((p) => p.k !== null && p.k !== undefined).length, 0);
});
