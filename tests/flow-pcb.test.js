import assert from 'node:assert/strict';
import test from 'node:test';
import { foldHostFrames, layoutColumns, overviewLayout } from '#lib/widgets/flow/layout.js';
import { flowPath } from '#lib/widgets/flow/overview.js';
import { traceLinks } from '#lib/widgets/flow/route.js';

test('flux PCB 45° : trace des pistes orthogonales biseautées avec rails parallèles et ports', () => {
	const rects = {
		a: { left: 0, right: 120, top: 20, bottom: 60 },
		b: { left: 260, right: 380, top: 10, bottom: 50 },
		c: { left: 260, right: 380, top: 110, bottom: 150 }
	};
	const routes = traceLinks(
		rects,
		[
			{ from: 'a', to: 'b', kind: 'https' },
			{ from: 'a', to: 'c', kind: 'tunnel' }
		],
		[],
		200,
		{ style: 'pcb' }
	);
	assert.equal(routes.length, 2);
	// Mode PCB : uniquement des segments droits M/L (chanfrein 45°), jamais de courbe Bézier C.
	for (const route of routes) {
		assert.doesNotMatch(route.d, /C/);
		assert.match(route.d, /^M[\d.]+ [\d.]+L/);
		assert.equal(typeof route.startX, 'number');
		assert.equal(typeof route.endX, 'number');
	}
	// Les deux liens dans le même couloir ont des rails verticaux distincts.
	const laneX = (/** @type {string} */ d) => d.match(/L([\d.]+) [\d.]+L\1 /)?.[1];
	assert.notEqual(laneX(routes[0].d), laneX(routes[1].d));

	// Deux liens longs qui contournent la même colonne intermédiaire reçoivent deux hauteurs Y distinctes.
	const skipRects = {
		a: { left: 0, right: 100, top: 80, bottom: 120 },
		mid: { left: 180, right: 280, top: 80, bottom: 120 },
		b: { left: 360, right: 460, top: 70, bottom: 110 },
		c: { left: 360, right: 460, top: 120, bottom: 160 }
	};
	const bypassed = traceLinks(
		skipRects,
		[
			{ from: 'a', to: 'b', kind: 'https' },
			{ from: 'a', to: 'c', kind: 'dns' }
		],
		[],
		220,
		{ style: 'pcb' }
	);
	const passY = (/** @type {string} */ d) => d.match(/L280\.0 ([\d.]+)/)?.[1];
	assert.ok(passY(bypassed[0].d) && passY(bypassed[1].d));
	assert.notEqual(passY(bypassed[0].d), passY(bypassed[1].d));

	// Débordement sous le bloc : un petit bloc (44 px) avec 7 sorties fait partir les excédentaires dessous.
	const crowdedRects = {
		caddy: { left: 0, right: 160, top: 80, bottom: 124 },
		...Object.fromEntries(
			Array.from({ length: 7 }, (_, i) => [
				`t${i}`,
				{ left: 320, right: 440, top: i * 40, bottom: i * 40 + 30 }
			])
		)
	};
	const crowded = traceLinks(
		crowdedRects,
		Array.from({ length: 7 }, (_, i) => ({ from: 'caddy', to: `t${i}`, kind: 'https' })),
		[],
		320,
		{ style: 'pcb' }
	);
	const onRight = crowded.filter((r) => r.startX === 160);
	const onBottom = crowded.filter((r) => r.startY === 124 && r.startX < 160);
	assert.ok(onRight.length >= 2 && onRight.length < 7);
	assert.equal(onRight.length + onBottom.length, 7);
	// Les sorties sous le bloc ont toutes des abscisses distinctes.
	assert.equal(new Set(onBottom.map((r) => r.startX)).size, onBottom.length);

	// Une piste qui contourne sous ce même bloc (ex. caméras passant sous Freebox) ne se superpose pas aux sorties inférieures.
	const withBypassRects = {
		cam: { left: 0, right: 100, top: 90, bottom: 130 },
		box: { left: 180, right: 340, top: 80, bottom: 124 },
		...Object.fromEntries(
			Array.from({ length: 6 }, (_, i) => [
				`d${i}`,
				{ left: 460, right: 580, top: i * 42, bottom: i * 42 + 30 }
			])
		)
	};
	const withBypass = traceLinks(
		withBypassRects,
		[
			...Array.from({ length: 6 }, (_, i) => ({ from: 'box', to: `d${i}`, kind: 'https' })),
			{ from: 'cam', to: 'd4', kind: 'rtsp' }
		],
		[],
		340,
		{ style: 'pcb' }
	);
	const boxBottomDrops = withBypass
		.filter((r) => r.from === 'box' && r.startY === 124)
		.map((r) => Number(r.d.match(/L340\.0 ([\d.]+)/)?.[1]));
	const camBypassY = Number(
		withBypass.find((r) => r.from === 'cam')?.d.match(/L340\.0 ([\d.]+)/)?.[1]
	);
	assert.ok(boxBottomDrops.length > 0 && Number.isFinite(camBypassY));
	for (const dropY of boxBottomDrops) {
		assert.ok(Math.abs(camBypassY - dropY) >= 10, `chevauchement ${camBypassY} vs ${dropY}`);
	}
});

test('flux macro : replie un hôte avec ≥ 2 invités, agrège ses liens et se déplie sur demande', () => {
	const nodes = [
		{ id: 'cf', kind: 'tunnel' },
		{ id: 'pve', kind: 'host' },
		{ id: 'plex', kind: 'guest', guest: 'pve/101' },
		{ id: 'haos', kind: 'guest', guest: 'pve/100' },
		{ id: 'nas', kind: 'nas' }
	];
	const rawLinks = [
		{ from: 'cf', to: 'plex', kind: 'tunnel', rate: 1000 },
		{ from: 'cf', to: 'haos', kind: 'tunnel', rate: 500 },
		{ from: 'plex', to: 'nas', kind: 'storage' }
	];
	const base = overviewLayout(nodes, rawLinks);

	// Par défaut (replié) : pas de twigs, lien unique cf -> pve avec ×2 et liste des invités.
	const macro = foldHostFrames({ nodes, ...base }, new Set());
	assert.equal(macro.collapsed.has('pve'), true);
	const incoming = macro.links.find((l) => l.from === 'cf' && l.to === 'pve');
	assert.equal(incoming?.count, 2);
	assert.equal(incoming?.rate, 1500);
	assert.equal(incoming?.twigs, undefined);
	assert.deepEqual([...(incoming?.guests ?? [])].sort(), ['haos', 'plex']);
	// Lien sortant plex -> nas rattaché proprement au bord de pve.
	const outgoing = macro.links.find((l) => l.from === 'pve' && l.to === 'nas');
	assert.ok(outgoing);
	assert.deepEqual(outgoing?.guests, ['plex']);

	// Déplié : pve n'est plus dans collapsed et les twigs / invités individuels reviennent.
	const open = foldHostFrames({ nodes, ...base }, new Set(['pve']));
	assert.equal(open.collapsed.has('pve'), false);
	assert.ok(open.links.some((l) => l.from === 'plex' && l.to === 'nas'));

	// Vue spécialisée avec ≥ 3 invités dans la même colonne sans liens internes : repliés sous pve.
	const wideNodes = [...nodes, { id: 'adg', kind: 'guest', guest: 'pve/104' }];
	const wideLinks = [
		{ from: 'cf', to: 'plex', kind: 'tunnel' },
		{ from: 'cf', to: 'haos', kind: 'tunnel' },
		{ from: 'cf', to: 'adg', kind: 'tunnel' }
	];
	const cols = layoutColumns(wideNodes, wideLinks);
	const lensMacro = foldHostFrames(
		{ nodes: wideNodes, links: wideLinks, columns: cols },
		new Set()
	);
	assert.equal(lensMacro.collapsed.has('pve'), true);
	assert.ok(lensMacro.columns.flat().includes('pve'));
	assert.ok(!lensMacro.columns.flat().includes('plex'));

	// Vue spécialisée type MAISON (chaîne interne Frigate -> Mosquitto -> HAOS sur le même hôte) : jamais repliée !
	const maisonNodes = [
		{ id: 'cam', kind: 'device' },
		{ id: 'pve', kind: 'host' },
		{ id: 'frigate', kind: 'guest', guest: 'pve/102' },
		{ id: 'mqtt', kind: 'guest', guest: 'pve/103' },
		{ id: 'haos', kind: 'guest', guest: 'pve/100' }
	];
	const maisonLinks = [
		{ from: 'cam', to: 'frigate', kind: 'rtsp' },
		{ from: 'frigate', to: 'mqtt', kind: 'mqtt' },
		{ from: 'mqtt', to: 'haos', kind: 'mqtt' }
	];
	const maisonCols = layoutColumns(maisonNodes, maisonLinks);
	const maisonFolded = foldHostFrames(
		{ nodes: maisonNodes, links: maisonLinks, columns: maisonCols },
		new Set()
	);
	assert.equal(maisonFolded.collapsed.size, 0);
	assert.equal(maisonFolded.columns.length, 4);
});

test('flowPath : isole la chaîne complète en amont/aval, y compris pour une puce d’invité', () => {
	const frames = new Map([['pve', ['plex', 'haos']]]);
	const links = [
		{ from: 'net', to: 'box', kind: 'wan' },
		{ from: 'box', to: 'cf', kind: 'tunnel' },
		{ from: 'cf', to: 'pve', kind: 'tunnel', guests: ['plex', 'haos'] },
		{ from: 'pve', to: 'unraid', kind: 'storage', guests: ['plex'] },
		{ from: 'box', to: 'vpn', kind: 'vpn' }
	];

	// Viser la puce « haos » allume net -> box -> cf -> pve, mais PAS unraid (réservé à plex) ni vpn.
	const forHaos = flowPath('haos', links, frames);
	assert.ok(forHaos);
	assert.equal(forHaos.nodes.has('net'), true);
	assert.equal(forHaos.nodes.has('cf'), true);
	assert.equal(forHaos.nodes.has('pve'), true);
	assert.equal(forHaos.nodes.has('unraid'), false);
	assert.equal(forHaos.nodes.has('vpn'), false);

	// Viser « plex » allume toute la chaîne jusqu'à unraid.
	const forPlex = flowPath('plex', links, frames);
	assert.equal(forPlex?.nodes.has('unraid'), true);
	assert.equal(forPlex?.nodes.has('net'), true);
	assert.equal(forPlex?.nodes.has('vpn'), false);
});
