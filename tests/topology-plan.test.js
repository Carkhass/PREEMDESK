import assert from 'node:assert/strict';
import test from 'node:test';
import { maskTopology } from '../src/lib/export/mask.js';
import { layoutPlan, LOGO, NAME, SEC } from '../src/lib/widgets/topology/blueprint.js';
import { focusLinks } from '../src/lib/widgets/topology/lanes.js';
import { fetchMockWidgets } from '#lib/providers/mock.js';
import { planContainers } from '#lib/providers/portainer.js';
import { KIND_LOGOS } from '#lib/widgets/services/logos.js';
import { MARK, markedHomelab, wiredHomelab } from './fixtures/homelab.js';
import { linkFaults } from './fixtures/plan-geometry.js';

/** @typedef {NonNullable<ReturnType<typeof layoutPlan>>} Plan */

/** @param {any} data @param {Partial<Parameters<typeof layoutPlan>[1]>} [options] @returns {Plan} */
const plan = (data, options) => {
	const made = layoutPlan(data, { width: 2500, height: 1290, foot: 38, tools: 200, ...options });
	assert.ok(made);
	return made;
};
/** @param {Plan} made */
const places = (made) =>
	JSON.stringify([
		made.tiles.map(({ id, x, y, w, h }) => [id, x, y, w, h]),
		made.panels.map(({ id, x, y, w, h }) => [id, x, y, w, h]),
		made.links.map((link) => link.pts)
	]);
/** Ce qui déborde ou se chevauche. @param {Plan} made */
const faults = (made) => {
	/** @type {string[]} */
	const bad = [];
	for (const tile of made.tiles) {
		if (tile.x < 0 || tile.y < 0 || tile.x + tile.w > made.width || tile.y + tile.h > made.height)
			bad.push(`hors de la feuille : ${tile.id}`);
		for (const row of tile.rows) {
			if ((row.base ?? 0) > tile.h + 1) bad.push(`sous le bord : ${tile.id}`);
			const spans = row.items
				.map((item) => {
					const width = item.text.length * item.size * 0.6;
					return item.anchor === 'end' ? [item.x - width, item.x] : [item.x, item.x + width];
				})
				.sort((a, b) => a[0] - b[0]);
			spans.forEach(([from, to], i) => {
				if (from < -1 || to > tile.w - 25) bad.push(`coupé : ${tile.id}`);
				if (i && from < spans[i - 1][1] - 0.5) bad.push(`texte sur texte : ${tile.id}`);
			});
		}
	}
	const blocks = [...made.tiles.filter((tile) => !tile.cell), ...made.panels];
	blocks.forEach((a, i) => {
		for (const b of blocks.slice(i + 1))
			if (a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y)
				bad.push(`${a.id} sur ${b.id}`);
	});
	for (const link of made.links)
		for (let i = 1; i < link.pts.length; i += 1) {
			const [[ax, ay], [bx, by]] = [link.pts[i - 1], link.pts[i]];
			for (const b of blocks)
				if (
					Math.min(ax, bx) < b.x + b.w - 1.5 &&
					Math.max(ax, bx) > b.x + 1.5 &&
					Math.min(ay, by) < b.y + b.h - 1.5 &&
					Math.max(ay, by) > b.y + 1.5
				)
					bad.push(`lien à travers ${b.id}`);
		}
	return bad;
};

test('masque : le plan garde ses rôles, ses états et ses liens', () => {
	const { data } = markedHomelab();
	data.nodes.at(-1).state = 'down';
	const masked = maskTopology(data);
	assert.equal(masked.nodes.at(-1)?.state, 'down');
	assert.equal(masked.links.length, data.links.length);
	const [real, fake] = [data, masked].map((d) =>
		plan(d).model.bays.map((bay) => bay.guests.length)
	);
	assert.deepEqual(fake, real);
});

test('plan 2D : lisible et sans recouvrement, du homelab vide à huit hôtes', () => {
	for (const size of [
		{ hosts: 0, guests: 0 },
		{ hosts: 1, guests: 2 },
		{ hosts: 3, guests: 4 },
		{ hosts: 1, guests: 20 },
		{ hosts: 8, guests: 3, lan: 30 }
	])
		for (const view of [
			{},
			{ showLan: true },
			{ width: 600, height: 420, lite: true },
			{ width: 380, height: 160, lite: true }
		]) {
			const { data } = markedHomelab(size);
			const made = plan(data, view);
			assert.deepEqual(faults(made), [], JSON.stringify({ ...size, ...view }));
			if ('lite' in view) assert.ok(made.namePx >= 11.6, `noms à ${made.namePx}`);
			else if (size.hosts < 8) {
				assert.ok(made.namePx >= 20, `noms à ${made.namePx}`);
				assert.ok(SEC / (NAME / made.namePx) >= 15);
			}
		}
	// Sans box, sans tunnel, sans NAS, et des noms de 40 lettres.
	const { data } = markedHomelab();
	data.nodes = data.nodes.filter((/** @type {any} */ n) => !/router|tunnel|nas/.test(n.kind));
	for (const node of data.nodes) node.name = 'serveur-de-sauvegarde-du-grenier-nord-01';
	assert.deepEqual(faults(plan(data)), []);
});

test('plan 2D : une panne ou une mesure ne déplace rien', () => {
	for (const view of [
		{},
		{ width: 600, height: 420, lite: true },
		{ width: 380, height: 160, lite: true }
	]) {
		const { data } = markedHomelab();
		const before = places(plan(data, view));
		const guest = data.nodes.find((/** @type {any} */ n) => n.kind === 'guest');
		Object.assign(guest, { state: 'down', cpu: null, ram: null });
		const host = data.nodes.find((/** @type {any} */ n) => n.kind === 'host');
		Object.assign(host, { cpu: 100, ram: 100 });
		for (const link of data.links) link.rate = 987654321;
		for (const c of data.containers) c.state = c.state === 'down' ? 'up' : 'down';
		assert.equal(places(plan(data, view)), before, JSON.stringify(view));
		Object.assign(host, { state: 'off', switchedOff: true, cpu: null, ram: null });
		assert.equal(places(plan(data, view)), before, 'hôte éteint');
	}
});

test('plan 2D : isoler une machine trace chacun de ses liens', () => {
	const { data } = markedHomelab();
	const made = plan(data);
	const proxy = data.nodes.find((/** @type {any} */ n) => n.kind === 'proxy');
	const traces = focusLinks(made, proxy.id);
	assert.equal(
		traces.length,
		data.links.filter((/** @type {any} */ l) => l.from === proxy.id).length
	);
	assert.ok(traces.every((trace) => trace.pts.length > 1));
});

test('plan 2D : un couloir par lien, au repos comme pour chaque machine isolée', () => {
	const demo = fetchMockWidgets(['topology']).topology.data;
	const { data: eight } = markedHomelab({ hosts: 8, guests: 3, lan: 30 });
	for (const [name, data] of Object.entries({ six: wiredHomelab(), demo, eight }))
		for (const [width, height] of [
			[1951, 1204],
			[1412, 881],
			[2927, 1806],
			[2400, 1350]
		])
			for (const showLan of [true, false]) {
				const made = plan(data, { width, height, showLan });
				assert.deepEqual(faults(made), [], `${name} ${width}`);
				// Au-delà de douze liens, les couloirs se resserrent : l'œil ne suit plus chacun de toute façon.
				const ids = made.model.nodes
					.map((/** @type {any} */ n) => n.id)
					.filter((id) => (made.model.related.get(id)?.size ?? 0) <= 13);
				for (const id of [undefined, ...ids]) {
					const { bad, gap, unlabelled } = linkFaults(made, id);
					const where = `${name} ${width}×${height} ${showLan ? 'avec' : 'sans'} LAN, ${id ?? 'repos'}`;
					assert.deepEqual(bad, [], where);
					// En 2560 × 1440 plein écran, la scène fait 1951 × 1204.
					if (width === 1951 && name !== 'eight') {
						assert.equal(unlabelled, 0, `lien sans son débit : ${where}`);
						assert.ok(gap / made.f >= 14, `${(gap / made.f).toFixed(1)} px : ${where}`);
					}
				}
				if (width === 1951 && name !== 'eight') {
					assert.ok(made.namePx >= 20, `noms à ${made.namePx}`);
					assert.ok(SEC / made.f >= 15, `détails à ${SEC / made.f}`);
				}
			}
});

test('plan 2D : chaque bout de lien tient à un bloc ou à son réseau, sur une ou plusieurs rangées', () => {
	const demo = fetchMockWidgets(['topology']).topology.data;
	const { data: eight } = markedHomelab({ hosts: 8, guests: 3, lan: 30 });
	for (const [name, data] of Object.entries({ demo, six: wiredHomelab(), eight })) {
		/** @type {Set<number>} */
		const seen = new Set();
		// L’export, le plein écran, puis des fenêtres et des cartes de plus en plus étroites.
		for (const [width, height, lite] of /** @type {const} */ ([
			[2400, 1350, false],
			[1951, 1204, false],
			[1000, 1500, false],
			[600, 1500, false],
			[1900, 1000, true],
			[900, 500, true],
			[700, 900, true],
			[500, 1100, true]
		])) {
			const made = plan(data, { width, height, lite, foot: 40 });
			// La démo range presque tout son cœur chez l’hôte Docker : ses rangées sont celles de la bordure.
			const parts = name === 'demo' ? made.model.edge : made.model.core;
			const core = new Set(parts.map((/** @type {any} */ n) => n.id));
			seen.add(new Set(made.tiles.filter((o) => core.has(o.id)).map((o) => o.y)).size);
			for (const id of [undefined, ...made.model.nodes.map((/** @type {any} */ n) => n.id)])
				assert.deepEqual(
					linkFaults(made, id).bad.filter((one) => one.startsWith('bout orphelin')),
					[],
					`${name} ${width}×${height}, ${id ?? 'repos'}`
				);
		}
		assert.ok(seen.has(1) && seen.has(2), `${name} : une et deux rangées d’équipements`);
	}
});

test('plan 2D : ni lien ni pastille sur la légende, le titre ou l’état du système', () => {
	const demo = fetchMockWidgets(['topology']).topology.data;
	const { data: eight } = markedHomelab({ hosts: 8, guests: 3, lan: 30 });
	for (const [name, data] of Object.entries({ demo, six: wiredHomelab(), eight }))
		// L’export, le plein écran en 2560 × 1440 et une petite fenêtre, puis la carte.
		for (const [width, height, lite] of /** @type {const} */ ([
			[2400, 1350, false],
			[1951, 1204, false],
			[1000, 700, false],
			[380, 600, true],
			[900, 500, true],
			[1900, 1000, true]
		])) {
			const made = plan(data, { width, height, lite, foot: 40 });
			assert.ok(width < 1951 || made.signs.length === 2 - Number(lite), 'la légende est là');
			for (const id of [undefined, ...made.model.nodes.map((/** @type {any} */ n) => n.id)])
				assert.deepEqual(
					linkFaults(made, id).bad.filter((one) => /title|legend/.test(one)),
					[],
					`${name} ${width}×${height}, ${id ?? 'repos'}`
				);
		}
});

test('plan 2D : le type et l’adresse d’un invité ne se séparent pas, un tunnel dit tous ses conteneurs', () => {
	const made = plan(wiredHomelab(), { width: 1951, height: 1204 });
	const written = (/** @type {string} */ id) =>
		made.tiles
			.filter((tile) => tile.id === id)
			.flatMap((tile) => tile.rows.flatMap((row) => row.items.map((item) => item.text)));
	assert.ok(written('102').includes('LXC 102 · 198.51.100.3'));
	assert.equal(written('vpn-a').slice(-2).join(' '), 'telechargeur, indexeur, films, sous-titres');
});

test('plan 2D : les conteneurs ne disent que leur nom, leur état et leur machine', () => {
	const docker = {
		list: [
			{ name: 'films', state: 'running', image: 'secret/films', stack: 'media' },
			{ name: 'notes', state: 'failing' },
			{ name: 'essai', state: 'exited' }
		]
	};
	assert.deepEqual(planContainers(docker, '192.0.2.5'), [
		{ name: 'films', state: 'up', ip: '192.0.2.5' },
		{ name: 'notes', state: 'down', ip: '192.0.2.5' },
		{ name: 'essai', state: 'off', ip: '192.0.2.5' }
	]);
	// Sans adresse, aucune machine à qui les rattacher.
	assert.deepEqual(planContainers(docker, undefined), []);
	assert.deepEqual(planContainers(null, '192.0.2.5'), []);
});

/** @param {Plan} made */
const texts = (made) =>
	[...made.tiles.flatMap((o) => o.rows.flatMap((r) => r.items)), ...made.footText].map(
		(o) => o.text
	);
/** @param {Plan} made */
const marks = (made) => made.tiles.flatMap((o) => o.rows.flatMap((r) => r.logos ?? []));

test('plan 2D : un logo par conteneur, celui en panne nommé, à toutes les tailles', () => {
	const { data } = markedHomelab();
	const fallen = data.containers[1].name;
	const { data: hidden } = markedHomelab();
	hidden.containers = [];
	for (const [width, height, lite, logos] of /** @type {const} */ ([
		[1951, 1204, false, 5],
		[1395, 457, true, 5],
		[1044, 332, true, 0],
		[600, 420, true, 0],
		[438, 181, true, 0]
	])) {
		const made = plan(data, { width, height, lite, foot: 38, tools: 160 });
		if (logos) {
			assert.equal(marks(made).length, logos, `${width}`);
			assert.deepEqual(
				marks(made).map((m) => m.state),
				['up', 'down', 'off', 'up', 'up']
			);
		}
		assert.ok(
			texts(made).some((text) => text.includes(fallen)),
			`${width} : ${fallen} nommé`
		);
		assert.deepEqual(faults(made), [], `${width}`);
	}
	// Sans conteneurs lus, rien de vide à leur place.
	assert.equal(marks(plan(hidden)).length, 0);
	assert.equal(plan(hidden).model.stats.down.length, 0);
});

test('plan 2D : un logo seul avec son nom grandit, à la même taille partout et sans déborder', () => {
	for (const [width, height] of [
		[1395, 457],
		[1250, 400]
	]) {
		const made = plan(wiredHomelab(), { width, height, lite: true, foot: 38, tools: 160 });
		const alone = made.tiles.filter((o) => o.sub && !o.cell && o.rows.length === 1);
		const sizes = new Set(alone.map((o) => o.rows[0].size ?? LOGO));
		assert.ok(alone.length > 5, `${width}`);
		assert.equal(sizes.size, 1, `${width}`);
		const [size] = sizes;
		assert.ok(size > LOGO, `${width} : ${size}`);
		assert.ok(alone.every((o) => size <= o.h && o.rows[0].items[0].x > size));
		assert.deepEqual(faults(made), [], `${width}`);
	}
});

test('plan 2D : un câble n’est épais que de sa vitesse lue, écrite dessus', () => {
	const { data } = markedHomelab();
	for (const [lineMbps, label] of /** @type {const} */ ([
		[2000, '2 Gb/s'],
		[500, '500 Mb/s'],
		[2500, '2,5 Gb/s'],
		[null, 'WAN']
	])) {
		const made = plan({ ...data, lineMbps });
		const thick = made.links.filter((l) => l.mbps);
		assert.equal(thick.length, lineMbps ? 1 : 0);
		assert.equal(made.links.find((l) => l.color === 'var(--d4)')?.label, label);
		for (const link of thick) assert.equal(link.label, label);
		assert.equal(
			made.footText.some((item) => item.text.startsWith('Épaisseur')),
			Boolean(lineMbps)
		);
	}
	// Sans la place d'écrire le chiffre, le lien reste fin et la légende d'épaisseur disparaît.
	const small = plan(data, { width: 600, height: 420, lite: true });
	assert.ok(small.links.every((l) => !l.mbps));
	assert.equal(
		small.footText.some((item) => item.text.startsWith('Épaisseur')),
		false
	);
});

test('plan 2D : anonyme, aucun logo ne trahit un service', () => {
	const { data } = markedHomelab();
	const ids = (/** @type {Plan} */ made) => [
		...marks(made).map((m) => m.id),
		...made.tiles.flatMap((o) => o.rows.flatMap((r) => r.logo ?? [])),
		...made.panels.map((p) => p.logo)
	];
	assert.ok(ids(plan(data)).includes('sonarr'));
	const allowed = new Set([...Object.values(KIND_LOGOS), 'service', 'docker', 'nas', 'router']);
	const masked = plan(maskTopology(data));
	assert.equal(marks(masked).length, 5);
	assert.deepEqual(
		ids(masked).filter((id) => !allowed.has(id)),
		[]
	);
	assert.deepEqual(
		texts(masked).filter((text) => text.match(MARK)),
		[]
	);
});

test('plan 2D (finition 1) : les invités réseau dans un hôte ne passent pas en majuscules, le haut, les hôtes et le stockage si', () => {
	const demo = fetchMockWidgets(['topology']).topology.data;
	const made = plan(demo, { width: 1951, height: 1204 });
	const nameOf = (/** @type {Plan} */ p, /** @type {string} */ id) =>
		p.tiles.find((t) => t.id === id && !t.cell)?.rows[0]?.items[0]?.text;
	// Équipements du haut et hôtes en majuscules
	assert.equal(nameOf(made, 'router'), 'ROUTEUR');
	assert.equal(nameOf(made, 'host'), 'PVE-01');
	assert.equal(made.panels.find((p) => p.kind === 'storage')?.title, 'NAS-01');
	// Invités réseau logés dans l'hôte : pas en tout-majuscules à côté des autres invités
	assert.equal(nameOf(made, 'proxy'), 'caddy');
	assert.equal(nameOf(made, 'dns'), 'adguard');
	assert.equal(nameOf(made, 'mqtt'), 'mosquitto');
	assert.equal(nameOf(made, '100'), 'home-assistant');

	// Casse d'origine conservée pour les noms mixtes ou en minuscules dans un hôte ; haut en majuscules.
	const custom = structuredClone(wiredHomelab());
	custom.nodes.find((/** @type {any} */ n) => n.id === 'dns').guest = '199';
	custom.nodes.find((/** @type {any} */ n) => n.id === 'mqtt').guest = '198';
	custom.nodes.push({
		id: 'dns-mix',
		kind: 'dns',
		name: 'AdGuard',
		role: 'dns',
		type: 'LXC 197',
		ip: '192.0.2.97',
		state: 'up',
		guest: '197'
	});
	const pCustom = plan(custom, { width: 1951, height: 1204 });
	assert.equal(nameOf(pCustom, 'dns'), 'filtre-dns');
	assert.equal(nameOf(pCustom, 'mqtt'), 'courrier');
	assert.equal(nameOf(pCustom, 'dns-mix'), 'AdGuard');
	assert.equal(nameOf(pCustom, 'proxy'), 'PORTIER');
	assert.equal(nameOf(pCustom, 'host'), 'PVE-1');
	assert.equal(pCustom.panels.find((p) => p.kind === 'storage')?.title, 'COFFRE');
});

test('plan 2D / 3D (finition 3) : les conteneurs en panne comptent sans doublon avec un nœud du graphe, hors éteints et non surveillés', async () => {
	const { planModel } = await import('../src/lib/widgets/topology/blueprint.js');
	const { data } = markedHomelab({ hosts: 1, guests: 2, lan: 0 });
	const guest = data.nodes.find((/** @type {any} */ n) => n.kind === 'guest');
	// Un conteneur tombé qui est aussi un nœud VPN du graphe + un conteneur tombé sans nœud dédié.
	data.nodes.push(
		{
			id: 'vpn-gluetun',
			kind: 'vpn',
			name: 'GLUETUN',
			state: 'down',
			unwatched: false,
			switchedOff: false,
			guest: null
		},
		{
			id: 'off-vm',
			kind: 'guest',
			name: 'vm-eteinte',
			state: 'off',
			unwatched: false,
			switchedOff: true,
			guest: '150'
		},
		{
			id: 'unwatched-vm',
			kind: 'guest',
			name: 'vm-muette',
			state: 'down',
			unwatched: true,
			switchedOff: false,
			guest: '151'
		}
	);
	data.containers = [
		{ name: 'gluetun', state: 'down', ip: guest.ip },
		{ name: 'encodeur-video', state: 'down', ip: guest.ip },
		{ name: 'arrete-volontaire', state: 'off', ip: guest.ip }
	];
	for (const lite of [false, true]) {
		const m = planModel(data, false, lite);
		const names = m.stats.down.map((d) => d.name.toLowerCase()).sort();
		assert.deepEqual(
			names,
			['encodeur-video', 'gluetun'],
			`lite=${lite} : gluetun compté une seule fois, encodeur-video inclus, éteints/non surveillés exclus`
		);
	}
	// Si l'hôte Docker lui-même est éteint exprès ou non surveillé, ses conteneurs ne comptent pas.
	const quiet = structuredClone(data);
	quiet.nodes.find((/** @type {any} */ n) => n.id === guest.id).state = 'off';
	assert.deepEqual(
		planModel(quiet, false, false).stats.down.map((d) => d.name.toLowerCase()),
		['gluetun']
	);

	// Conteneur en panne homonyme d'un nœud réseau resté en ligne : compte une fois (lite et complet).
	// Homonyme d'un nœud éteint exprès ou non surveillé : ne compte pas.
	const { data: netCase } = markedHomelab({ hosts: 1, guests: 1, lan: 0 });
	const dockerGuest = netCase.nodes.find((/** @type {any} */ n) => n.kind === 'guest');
	netCase.nodes = netCase.nodes.filter(
		(/** @type {any} */ n) => n.kind !== 'proxy' && n.kind !== 'dns'
	);
	netCase.nodes.push(
		{
			id: 'proxy',
			kind: 'proxy',
			name: 'CADDY',
			state: 'up',
			unwatched: false,
			switchedOff: false,
			guest: null
		},
		{
			id: 'dns-off',
			kind: 'dns',
			name: 'ADGUARD',
			state: 'off',
			unwatched: false,
			switchedOff: true,
			guest: null
		},
		{
			id: 'vpn-unw',
			kind: 'vpn',
			name: 'WIRE',
			state: 'unknown',
			unwatched: true,
			switchedOff: false,
			guest: null
		},
		{
			id: 'vpn-down',
			kind: 'vpn',
			name: 'GLUETUN',
			state: 'down',
			unwatched: false,
			switchedOff: false,
			guest: null
		}
	);
	netCase.containers = [
		{ name: 'caddy', state: 'down', ip: dockerGuest.ip },
		{ name: 'adguard', state: 'down', ip: dockerGuest.ip },
		{ name: 'wire', state: 'down', ip: dockerGuest.ip },
		{ name: 'gluetun', state: 'down', ip: dockerGuest.ip }
	];
	for (const lite of [false, true]) {
		const m = planModel(netCase, false, lite);
		assert.deepEqual(
			m.stats.down.map((d) => d.name.toLowerCase()).sort(),
			['caddy', 'gluetun'],
			`lite=${lite} : caddy (nœud up) compte une fois, gluetun (nœud down) une fois, adguard (off) et wire (unwatched) exclus`
		);
	}
});
