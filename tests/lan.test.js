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

test('scène : un réseau câblé chargé tient sans qu’un nom touche un autre nom ou un fil', async () => {
	const { layoutScene } = await import('#lib/widgets/lan/layout.js');
	/** @type {any[]} */ const devices = [];
	const add = (/** @type {string} */ id, over = {}) => {
		devices.push({
			id,
			name: `appareil ${id}`,
			kind: 'server',
			link: 'wired',
			online: true,
			...over
		});
		return id;
	};
	const many = (/** @type {string} */ p, /** @type {number} */ n) =>
		Array.from({ length: n }, (_, i) => add(`${p}${i}`));
	const boxPorts = [
		...Array.from({ length: 4 }, (_, i) => ({
			label: `d${i}`,
			kind: 'device',
			device: add(`d${i}`),
			speed: 1000
		})),
		...[7, 5, 3].map((n, i) => ({
			label: `h${i}`,
			kind: 'hub',
			behind: many(`h${i}-`, n),
			count: n,
			speed: 1000
		})),
		{ label: 's0', kind: 'switch', switch: 's0', speed: 10000 },
		{ label: 's1', kind: 'switch', switch: 's1', speed: 1000 }
	];
	many('loose', 5).forEach((id) => (devices.find((d) => d.id === id).place = { type: 'unknown' }));
	const switchOf = (/** @type {string} */ id) => ({
		id,
		name: id,
		model: '',
		boxPort: id,
		ports: Array.from({ length: 16 }, (_, i) => {
			const port = {
				name: `${i + 1}`,
				uplink: i === 15,
				speed: 1000,
				device: null,
				behind: [],
				count: 0
			};
			if (i % 4 === 1) return { ...port, behind: many(`${id}h${i}-`, 4), count: 4 };
			if (i < 15) return { ...port, device: add(`${id}p${i}`) };
			return port;
		})
	});
	const scene = /** @type {any} */ ({
		devices,
		box: { ports: boxPorts },
		switches: [switchOf('s0'), switchOf('s1')],
		stars: []
	});
	const filters = { wifi: true, wired: true, offline: false, off: {}, open: {} };
	for (const open of [true, false]) {
		const layout = layoutScene(scene, filters, { limit: 8, picked: null, open });
		// La place des noms, comme le composant les pose : sous un plot, sur la largeur où ils passent à la ligne ; à
		// droite, le nom puis le débit.
		const boxes = [
			...layout.pads.map((/** @type {any} */ p) => ({
				id: p.id,
				r:
					p.side === 'below'
						? [p.x - p.wrap / 2, p.y + 12, p.x + p.wrap / 2, p.y + 40]
						: [p.x + 14, p.y - 8, p.x + 14 + p.wrap - 8 + 60, p.y + 8]
			})),
			...layout.strips.map((/** @type {any} */ s) => ({
				id: s.label,
				r: [s.x, s.y, s.x + 90, s.y + 12]
			}))
		];
		const hit = (/** @type {number[]} */ a, /** @type {number[]} */ b) =>
			a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
		for (const [i, a] of boxes.entries())
			for (const b of boxes.slice(i + 1))
				assert.ok(!hit(a.r, b.r), `${open ? 'déplié' : 'replié'} : ${a.id} touche ${b.id}`);
		for (const trace of layout.traces) {
			const pts = [...trace.d.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map((m) => [+m[1], +m[2]]);
			for (const [k, [x1, y1]] of pts.slice(0, -1).entries()) {
				const [x2, y2] = pts[k + 1];
				const seg = [
					Math.min(x1, x2),
					Math.min(y1, y2),
					Math.max(x1, x2) + 0.1,
					Math.max(y1, y2) + 0.1
				];
				// Les fils d'un plot déplié partent de lui : ils ne comptent pas contre son propre nom.
				for (const b of boxes)
					assert.ok(
						trace.id.startsWith(`child:${b.id}:`) || !hit(seg, b.r),
						`${open ? 'déplié' : 'replié'} : le fil ${trace.id} traverse ${b.id}`
					);
			}
		}
		// Les switchs 16 ports passent en colonnes verticales compactes (largeur bien sous les ~2000 px d'une rangée).
		const swPads = layout.pads.filter((/** @type {any} */ p) => p.id.startsWith('s0'));
		const swSpan =
			Math.max(...swPads.map((/** @type {any} */ p) => p.x)) -
			Math.min(...swPads.map((/** @type {any} */ p) => p.x));
		assert.ok(swSpan < 900, `emprise switch 16 ports attendue < 900 px, reçu ${swSpan}`);
	}
});

test('scène : MAC dupliquées, switchs SNMP en cascade et AP Wi-Fi sur un port SNMP', () => {
	const scene = lanScene(
		{
			devices: [
				// Même MAC deux fois (table ARP multi-IP) : un seul appareil émis.
				device(1, { name: '192.0.2.1', ip: '192.0.2.1' }),
				device(1, { name: 'proxmox-main', ip: '192.0.2.10' }),
				device(2),
				device(3),
				// 6 clients Wi-Fi vus derrière le port 1 (AP Wi-Fi), ne doivent pas battre le vrai uplink (port 8).
				...Array.from({ length: 6 }, (_, i) =>
					device(20 + i, { link: 'wifi', ap: 'box', signal: -58 })
				)
			],
			boxPorts: [boxPort(1, [mac(1), mac(2), mac(3)])],
			switches: [
				{
					id: 's0',
					name: 'core',
					ports: [
						{ index: 1, short: '1', state: 'up', speed: 1000 },
						{ index: 2, short: '2', state: 'up', speed: 1000 },
						{ index: 8, short: '8', state: 'up', speed: 1000 }
					],
					macs: {
						1: Array.from({ length: 6 }, (_, i) => mac(20 + i)),
						// Port 2 voit derrière lui le switch s1 (mac 2 et 3).
						2: [mac(2), mac(3)],
						// Port 8 voit la box (mac 99 inconnue) + mac 1.
						8: [mac(99), mac(1)]
					}
				},
				{
					id: 's1',
					name: 'bureau',
					ports: [
						{ index: 1, short: '1', state: 'up', speed: 1000 },
						{ index: 2, short: '2', state: 'up', speed: 1000 },
						{ index: 8, short: '8', state: 'up', speed: 1000 }
					],
					macs: {
						1: [mac(2)],
						2: [mac(3)],
						8: [mac(99), mac(1)]
					}
				}
			],
			wifi: true
		},
		idOf
	);
	// Aucun ID d'appareil dupliqué.
	const ids = scene.devices.map((d) => d.id);
	assert.equal(new Set(ids).size, ids.length);
	assert.equal(scene.devices.find((d) => d.id === 'id-01')?.name, 'proxmox-main');
	// Port 8 est bien l'uplink de s0, pas le port 1 (AP Wi-Fi).
	const s0 = scene.switches[0];
	assert.equal(s0.ports.find((p) => p.name === '8')?.uplink, true);
	assert.equal(s0.ports.find((p) => p.name === '1')?.uplink, false);
	// Les appareils placés seuls sur s1 ne sont pas dupliqués dans s0.port[2].behind.
	assert.deepEqual(s0.ports.find((p) => p.name === '2')?.behind, []);
});

test('scène : 2 répéteurs Wi-Fi et filtre WI-FI coupé restent sans arc négatif ni étoile fantôme', async () => {
	const { layoutScene } = await import('#lib/widgets/lan/layout.js');
	const scene = /** @type {any} */ ({
		devices: [
			{
				id: 'w1',
				name: 'tel1',
				kind: 'phone',
				link: 'wifi',
				online: true,
				signal: -55,
				star: 'box'
			},
			{
				id: 'w2',
				name: 'tel2',
				kind: 'phone',
				link: 'wifi',
				online: true,
				signal: -60,
				star: 'r1'
			},
			{ id: 'w3', name: 'tel3', kind: 'phone', link: 'wifi', online: true, signal: -62, star: 'r2' }
		],
		box: { ports: [] },
		switches: [],
		stars: [
			{ id: 'box', kind: 'box', link: null },
			{ id: 'r1', kind: 'repeater', link: { signal: -58, wired: false } },
			{ id: 'r2', kind: 'repeater', link: { signal: null, wired: true } }
		]
	});
	const withWifi = layoutScene(
		scene,
		{ wifi: true, wired: true, offline: false, off: {}, open: {} },
		{ limit: 8, picked: null }
	);
	assert.equal(withWifi.stars.length, 3);
	assert.equal(withWifi.nodes.length, 3);
	// Aucune coordonnée NaN et les deux liens de répéteurs ont des tracés distincts.
	const relays = withWifi.traces.filter((t) => t.id.startsWith('relay:'));
	assert.equal(relays.length, 2);
	assert.notEqual(relays[0].d, relays[1].d);
	assert.ok(relays.every((t) => !t.d.includes('NaN')));
	// Filtre WI-FI coupé : plus aucune étoile ni lien radio à l'écran.
	const noWifi = layoutScene(
		scene,
		{ wifi: false, wired: true, offline: false, off: {}, open: {} },
		{ limit: 8, picked: null }
	);
	assert.equal(noWifi.stars.length, 0);
	assert.equal(noWifi.traces.filter((t) => t.id === 'radio').length, 0);
});

test('cadrage : la fiche décale la scène dans la place libre, et ne la rapetisse que si elle n’y tient pas', async () => {
	const { frameScene } = await import('#lib/widgets/lan/layout.js');
	const stage = { width: 1000, height: 500 };
	/** Les bords de la scène, en pixels de la carte. @param {{ width: number, height: number }} scene @param {number} reserve */
	const edges = (scene, reserve) => {
		const { scale, x } = frameScene(scene, stage, reserve);
		const half = (scene.width * scale) / 2;
		return { scale, x, left: 500 + x - half, right: 500 + x + half };
	};
	// Sans fiche : centrée, à la plus grande échelle qui tient, ×2 au plus.
	assert.deepEqual(frameScene({ width: 1000, height: 250 }, stage), { scale: 1, x: 0 });
	assert.deepEqual(frameScene({ width: 100, height: 100 }, stage), { scale: 2, x: 0 });
	// Assez de vide à droite : rien ne bouge.
	assert.deepEqual(frameScene({ width: 400, height: 500 }, stage, 200), { scale: 1, x: 0 });
	// Du vide à gauche : elle glisse juste ce qu’il faut, à la même échelle.
	assert.deepEqual(edges({ width: 700, height: 500 }, 250), {
		scale: 1,
		x: -100,
		left: 50,
		right: 750
	});
	// Toute la largeur prise : elle rapetisse jusqu’à tenir, sans rien couper à gauche.
	assert.deepEqual(edges({ width: 1000, height: 500 }, 250), {
		scale: 0.75,
		x: -125,
		left: 0,
		right: 750
	});
});

test("étiquettes d'arcs Wi-Fi : aucun chevauchement, plusieurs tailles, une et trois bornes, filtres et export anonyme", async () => {
	const { layoutScene, KIND_COLORS } = await import('#lib/widgets/lan/layout.js');
	const { maskLan } = await import('#lib/export/mask.js');
	const { setLocale } = await import('#lib/i18n/t.js');
	setLocale('fr-FR');

	const makeWifiScene = (/** @type {boolean} */ threeStars) => {
		const devices = [
			{
				id: 'w0',
				name: 'boitier',
				kind: 'tv',
				link: 'wired',
				online: true,
				place: { type: 'box', port: 'LAN 1' }
			},
			...Array.from({ length: 8 }, (_, i) => ({
				id: `c${i}`,
				name: `portable-${i}`,
				kind: 'computer',
				link: 'wifi',
				online: true,
				signal: -50 - i * 3,
				down: i === 0 ? 500_000 : 1000,
				up: 500,
				star: 'box'
			})),
			...Array.from({ length: 4 }, (_, i) => ({
				id: `p${i}`,
				name: `tel-${i}`,
				kind: 'phone',
				link: 'wifi',
				online: i < 3,
				signal: i < 3 ? -52 - i * 6 : null,
				down: i === 0 ? 900_000 : 1000,
				up: 200,
				star: 'box'
			})),
			...Array.from({ length: 3 }, (_, i) => ({
				id: `t${i}`,
				name: `tele-${i}`,
				kind: 'tv',
				link: 'wifi',
				online: true,
				signal: -58 - i * 5,
				down: 300_000,
				up: 100,
				star: 'box'
			})),
			{
				id: 'h0',
				name: 'lampe-1',
				kind: 'home',
				link: 'wifi',
				online: true,
				signal: -65,
				down: 200,
				up: 100,
				star: 'box'
			},
			{
				id: 'h1',
				name: 'lampe-2',
				kind: 'home',
				link: 'wifi',
				online: true,
				signal: -72,
				down: 200,
				up: 100,
				star: 'box'
			},
			{
				id: 's0',
				name: 'mini-srv',
				kind: 'server',
				link: 'wifi',
				online: true,
				signal: -62,
				down: 200,
				up: 100,
				star: 'box'
			},
			{
				id: 'g0',
				name: 'console-1',
				kind: 'console',
				link: 'wifi',
				online: true,
				signal: -60,
				down: 200,
				up: 100,
				star: 'box'
			},
			{
				id: 'o0',
				name: 'module-1',
				kind: 'other',
				link: 'wifi',
				online: true,
				signal: -74,
				down: 200,
				up: 100,
				star: 'box'
			}
		];
		/** @type {any[]} */
		const stars = [{ id: 'box', kind: 'box', link: null }];
		if (threeStars) {
			stars.push(
				{ id: 'r1', kind: 'repeater', link: { signal: -54, wired: false } },
				{ id: 'r2', kind: 'repeater', link: { signal: null, wired: true } }
			);
			devices.push(
				{
					id: 'r1t',
					name: 'tele-etage',
					kind: 'tv',
					link: 'wifi',
					online: true,
					signal: -56,
					down: 400_000,
					up: 100,
					star: 'r1'
				},
				{
					id: 'r1p',
					name: 'tel-etage',
					kind: 'phone',
					link: 'wifi',
					online: true,
					signal: -62,
					down: 50_000,
					up: 100,
					star: 'r1'
				},
				{
					id: 'r1h',
					name: 'capteur-etage',
					kind: 'home',
					link: 'wifi',
					online: true,
					signal: -70,
					down: 500,
					up: 100,
					star: 'r1'
				},
				{
					id: 'r2c',
					name: 'pc-atelier',
					kind: 'computer',
					link: 'wifi',
					online: true,
					signal: -58,
					down: 150_000,
					up: 100,
					star: 'r2'
				},
				{
					id: 'r2h',
					name: 'cam-jardin',
					kind: 'home',
					link: 'wifi',
					online: true,
					signal: -64,
					down: 200_000,
					up: 100,
					star: 'r2'
				}
			);
		}
		return /** @type {any} */ ({
			source: 'box-test',
			devices,
			internet: { state: 'up', down: 1_000_000, up: 200_000 },
			box: {
				ports: [{ label: 'LAN 1', kind: 'device', device: 'w0', speed: 1000, behind: [], count: 1 }]
			},
			switches: [],
			stars,
			online: devices.filter((d) => d.online).length,
			known: devices.length
		});
	};

	const hit = (/** @type {number[]} */ a, /** @type {number[]} */ b) =>
		a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
	const hitCircle = (
		/** @type {number[]} */ r,
		/** @type {number} */ cx,
		/** @type {number} */ cy,
		/** @type {number} */ rad
	) => {
		const dx = Math.max(r[0] - cx, 0, cx - r[2]);
		const dy = Math.max(r[1] - cy, 0, cy - r[3]);
		return dx * dx + dy * dy < rad * rad;
	};
	const verifyClean = (
		/** @type {any} */ layout,
		/** @type {number} */ viewScale,
		/** @type {string} */ tag
	) => {
		for (let i = 0; i < layout.arcLabels.length; i++) {
			const lbl = layout.arcLabels[i];
			const [x0, y0, x1, y1] = lbl.box;
			assert.ok(
				x0 >= 0 && y0 >= 0 && x1 <= layout.width && y1 <= layout.height,
				`${tag} hors scène : ${lbl.text}`
			);
			assert.ok(
				lbl.size * Math.min(1, viewScale) >= 11,
				`${tag} taille lisible >= 11 px : ${lbl.text}`
			);
			assert.equal(lbl.color, KIND_COLORS[lbl.kind], `${tag} couleur de l'arc`);
			// Jamais sur une autre étiquette d'arc
			for (const other of layout.arcLabels.slice(i + 1)) {
				assert.ok(!hit(lbl.box, other.box), `${tag} chevauchement ${lbl.text} / ${other.text}`);
			}
			// Jamais dans le disque d'une étoile (points, liens Wi-Fi, repères dBm)
			for (const s of layout.stars) {
				assert.ok(
					!hitCircle(lbl.box, s.x, s.y, s.sz * 136),
					`${tag} ${lbl.text} entre dans l'étoile ${s.id}`
				);
			}
			// Jamais sur un repère dBm ni un label répéteur
			for (const rl of layout.ringLabels) {
				assert.ok(
					!hit(lbl.box, [rl.x - 18, rl.y - 10, rl.x + 18, rl.y + 4]),
					`${tag} ${lbl.text} touche dBm`
				);
			}
			for (const rlbl of layout.labels) {
				assert.ok(
					!hit(lbl.box, [rlbl.x - 4, rlbl.y - 10, rlbl.x + 70, rlbl.y + 18]),
					`${tag} ${lbl.text} touche répéteur`
				);
			}
			// Jamais sur un point Wi-Fi
			for (const n of layout.nodes) {
				const r = n.group ? 16 : 7;
				assert.ok(
					!hit(lbl.box, [n.x - r, n.y - r, n.x + r, n.y + r]),
					`${tag} ${lbl.text} touche le point ${n.id}`
				);
			}
		}
	};

	const baseFilters = { wifi: true, wired: true, offline: false, off: {}, open: {} };
	for (const threeStars of [false, true]) {
		const sc = makeWifiScene(threeStars);
		for (const [label, viewScale, limit, aspect] of /** @type {const} */ ([
			['2560', 1.4, 12, 16 / 9],
			['1920', 1.0, 8, 16 / 9],
			['moyenne', 0.72, 5, 4 / 3],
			['petite', 0.5, 3, 1.2]
		])) {
			const layout = layoutScene(sc, baseFilters, { limit, picked: null, aspect, viewScale });
			verifyClean(layout, viewScale, `${threeStars ? '3-bornes' : '1-borne'}/${label}`);
			if (!threeStars && viewScale >= 1) {
				const comp = layout.arcLabels.find((/** @type {any} */ l) => l.kind === 'computer');
				assert.equal(comp?.text, 'ORDINATEURS · 8');
			}
		}
	}

	// Suit les filtres (classe masquée, hors ligne, Wi-Fi coupé) et les classes repliées.
	const one = makeWifiScene(false);
	const grouped = layoutScene(one, baseFilters, {
		limit: 3,
		picked: null,
		aspect: 16 / 9,
		viewScale: 1
	});
	assert.equal(grouped.arcLabels.find((/** @type {any} */ l) => l.kind === 'computer')?.count, 8);
	const noComp = layoutScene(
		one,
		{ ...baseFilters, off: { computer: true } },
		{ limit: 8, picked: null, aspect: 16 / 9, viewScale: 1 }
	);
	assert.equal(
		noComp.arcLabels.find((/** @type {any} */ l) => l.kind === 'computer'),
		undefined
	);
	const withOff = layoutScene(
		one,
		{ ...baseFilters, offline: true },
		{ limit: 8, picked: null, aspect: 16 / 9, viewScale: 1 }
	);
	assert.equal(withOff.arcLabels.find((/** @type {any} */ l) => l.kind === 'phone')?.count, 4);
	const noWifi = layoutScene(
		one,
		{ ...baseFilters, wifi: false },
		{ limit: 8, picked: null, aspect: 16 / 9, viewScale: 1 }
	);
	assert.equal(noWifi.arcLabels.length, 0);

	// Export anonyme : garde les types et comptes sans aucun nom d'appareil.
	const masked = /** @type {any} */ (maskLan(one));
	const exported = layoutScene(masked, baseFilters, {
		limit: 12,
		picked: null,
		open: true,
		roomy: true,
		aspect: 16 / 9,
		viewScale: 1,
		allNodeLabels: true
	});
	verifyClean(exported, 1, 'export-anonyme');
	assert.ok(exported.arcLabels.some((/** @type {any} */ l) => l.text === 'ORDINATEURS · 8'));
	assert.ok(
		exported.arcLabels.every((/** @type {any} */ l) => !/portable|tel-|tele-/i.test(l.text))
	);
});

test('couleurs KIND_COLORS : écarts CIEDE2000 (normal, deutéranope, protanope), contraste et séparation des états/Wi-Fi', async () => {
	const { KIND_COLORS } = await import('#lib/widgets/lan/layout.js');
	const { THEMES } = await import('#lib/theme/themes.js');

	const srgbToLin = (/** @type {number} */ c) =>
		c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	const hexToLin = (/** @type {string} */ hex) =>
		[1, 3, 5].map((i) => srgbToLin(parseInt(hex.slice(i, i + 2), 16) / 255));
	const lum = (/** @type {string} */ hex) => {
		const [r, g, b] = hexToLin(hex);
		return 0.2126 * r + 0.7152 * g + 0.0722 * b;
	};
	const contrast = (/** @type {string} */ hex, bg = '#07070b') => {
		const l1 = lum(hex);
		const l2 = lum(bg);
		return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
	};
	const DEUT = [
		[0.367322, 0.860646, -0.227968],
		[0.280085, 0.672501, 0.047413],
		[-0.01182, 0.04294, 0.968881]
	];
	const PROT = [
		[0.152286, 1.052583, -0.204868],
		[0.114503, 0.786281, 0.099216],
		[-0.003882, -0.048116, 1.051998]
	];
	const mat = (/** @type {number[]} */ lin, /** @type {number[][]} */ m) =>
		m.map((r) => Math.max(0, Math.min(1, r[0] * lin[0] + r[1] * lin[1] + r[2] * lin[2])));
	const linToLab = (/** @type {number[]} */ [r, g, b]) => {
		const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047;
		const y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
		const z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883;
		const f = (/** @type {number} */ v) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
		const [fx, fy, fz] = [f(x), f(y), f(z)];
		return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
	};
	const ciede2000 = (
		/** @type {number[]} */ [L1, a1, b1],
		/** @type {number[]} */ [L2, a2, b2]
	) => {
		const rad = Math.PI / 180;
		const deg = 180 / Math.PI;
		const C1 = Math.hypot(a1, b1);
		const C2 = Math.hypot(a2, b2);
		const Cbar = (C1 + C2) / 2;
		const G = 0.5 * (1 - Math.sqrt(Cbar ** 7 / (Cbar ** 7 + 25 ** 7)));
		const a1p = (1 + G) * a1;
		const a2p = (1 + G) * a2;
		const C1p = Math.hypot(a1p, b1);
		const C2p = Math.hypot(a2p, b2);
		const h1p = C1p === 0 ? 0 : (Math.atan2(b1, a1p) * deg + 360) % 360;
		const h2p = C2p === 0 ? 0 : (Math.atan2(b2, a2p) * deg + 360) % 360;
		const dLp = L2 - L1;
		const dCp = C2p - C1p;
		let dhp = 0;
		if (C1p * C2p !== 0) {
			const d = h2p - h1p;
			dhp = Math.abs(d) <= 180 ? d : d > 180 ? d - 360 : d + 360;
		}
		const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp / 2) * rad);
		const Lbp = (L1 + L2) / 2;
		const Cbp = (C1p + C2p) / 2;
		let hbp = h1p + h2p;
		if (C1p * C2p !== 0) {
			hbp =
				Math.abs(h1p - h2p) <= 180
					? (h1p + h2p) / 2
					: h1p + h2p < 360
						? (h1p + h2p + 360) / 2
						: (h1p + h2p - 360) / 2;
		}
		const T =
			1 -
			0.17 * Math.cos((hbp - 30) * rad) +
			0.24 * Math.cos(2 * hbp * rad) +
			0.32 * Math.cos((3 * hbp + 6) * rad) -
			0.2 * Math.cos((4 * hbp - 63) * rad);
		const dTheta = 30 * Math.exp(-(((hbp - 275) / 25) ** 2));
		const RC = 2 * Math.sqrt(Cbp ** 7 / (Cbp ** 7 + 25 ** 7));
		const SL = 1 + (0.015 * (Lbp - 50) ** 2) / Math.sqrt(20 + (Lbp - 50) ** 2);
		const SC = 1 + 0.045 * Cbp;
		const SH = 1 + 0.015 * Cbp * T;
		const RT = -Math.sin(2 * dTheta * rad) * RC;
		return Math.sqrt(
			(dLp / SL) ** 2 + (dCp / SC) ** 2 + (dHp / SH) ** 2 + RT * (dCp / SC) * (dHp / SH)
		);
	};
	const delta = (/** @type {string} */ a, /** @type {string} */ b, mode = 'normal') => {
		let l1 = hexToLin(a);
		let l2 = hexToLin(b);
		if (mode === 'deut') {
			l1 = mat(l1, DEUT);
			l2 = mat(l2, DEUT);
		} else if (mode === 'prot') {
			l1 = mat(l1, PROT);
			l2 = mat(l2, PROT);
		}
		return ciede2000(linToLab(l1), linToLab(l2));
	};

	const keys = Object.keys(KIND_COLORS);
	// Contraste >= 4.5:1 (et bien au-delà de 3:1) sur le fond sombre de la scène (#07070b)
	for (const k of keys) {
		assert.ok(contrast(KIND_COLORS[k], '#07070b') >= 4.5, `contraste insuffisant pour ${k}`);
	}
	// Séparation entre toutes les paires : minimum global >= 19 en vision normale (était 14,27)
	for (let i = 0; i < keys.length; i++) {
		for (let j = i + 1; j < keys.length; j++) {
			const a = keys[i];
			const b = keys[j];
			const d = delta(KIND_COLORS[a], KIND_COLORS[b], 'normal');
			assert.ok(d >= 19, `paire trop proche en vision normale : ${a}-${b} (${d.toFixed(2)})`);
		}
	}
	// Trio autrefois confondu (ordinateurs, télés, téléphones) bien séparé en vision normale et daltonienne
	assert.ok(delta(KIND_COLORS.computer, KIND_COLORS.tv, 'normal') >= 24);
	assert.ok(delta(KIND_COLORS.computer, KIND_COLORS.tv, 'deut') >= 18);
	assert.ok(delta(KIND_COLORS.computer, KIND_COLORS.tv, 'prot') >= 14);
	assert.ok(delta(KIND_COLORS.phone, KIND_COLORS.tv, 'normal') >= 35);
	assert.ok(delta(KIND_COLORS.phone, KIND_COLORS.computer, 'normal') >= 22);
	// Loin des états (vert, orange, rouge) et des liaisons Wi-Fi var(--sec) des cinq thèmes
	const states = ['#7bd66b', '#7ad46a', '#ff9f1c', '#ff1a1a'];
	const secs = [...new Set(Object.values(THEMES).map((t) => t.sec))];
	for (const k of ['tv', 'home', 'computer', 'phone']) {
		for (const ref of [...states, ...secs]) {
			const d = delta(KIND_COLORS[k], ref, 'normal');
			assert.ok(d >= 18, `${k} (${KIND_COLORS[k]}) trop proche de ${ref} (${d.toFixed(2)})`);
		}
	}
});

test('filtres LAN : comptage des appareils masqués, normalisation et réinitialisation', async () => {
	const { countHiddenLanDevices, defaultLanFilters, hasHiddenLanFilter, parseLanFilters } =
		await import('#lib/widgets/lan/filters.js');

	const devices = [
		{ id: '1', online: true, link: 'wired', kind: 'server' },
		{ id: '2', online: true, link: 'wifi', kind: 'phone' },
		{ id: '3', online: true, link: 'wifi', kind: 'phone' },
		{ id: '4', online: false, link: 'wifi', kind: 'phone' },
		{ id: '5', online: false, link: 'wired', kind: 'computer' }
	];

	const def = defaultLanFilters();
	assert.equal(countHiddenLanDevices(devices, def), 0);
	assert.equal(hasHiddenLanFilter(def), false);

	// Masquer Téléphones : 2 en ligne (le hors ligne ne compte pas tant que HORS LIGNE est coupé)
	const noPhone = { ...def, off: { phone: true } };
	assert.equal(countHiddenLanDevices(devices, noPhone), 2);
	assert.equal(hasHiddenLanFilter(noPhone), true);

	// Avec HORS LIGNE actif, le téléphone hors ligne s'ajoute au compte
	assert.equal(countHiddenLanDevices(devices, { ...noPhone, offline: true }), 3);

	// Masquer Wi-Fi + Téléphones ne compte pas deux fois les téléphones Wi-Fi
	assert.equal(countHiddenLanDevices(devices, { ...noPhone, wifi: false }), 2);
	assert.equal(countHiddenLanDevices(devices, { ...noPhone, wifi: false, offline: true }), 3);

	// Masquer Câble : 1 en ligne, 2 avec hors ligne
	assert.equal(countHiddenLanDevices(devices, { ...def, wired: false }), 1);
	assert.equal(countHiddenLanDevices(devices, { ...def, wired: false, offline: true }), 2);

	// Compatibilité avec le format localStorage existant
	assert.deepEqual(
		parseLanFilters({ wifi: false, wired: true, offline: true, off: { phone: true, tv: false } }),
		{ wifi: false, wired: true, offline: true, off: { phone: true } }
	);
	assert.deepEqual(parseLanFilters(null), {
		wifi: true,
		wired: true,
		offline: false,
		off: {}
	});
});
