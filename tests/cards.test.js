import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardSource, freeSources, mobileKey } from '#lib/config/instances.js';
import { DEFAULTS } from '#lib/theme/appearance.js';
import { cameraShare, resolveLayout } from '#lib/widgets/layout.js';
import { addToPlateau } from '#lib/widgets/plateau.js';
import { EditRefused, applyEdits } from '#lib/config/write.js';
import { mapCameras } from '#lib/providers/frigate.js';

const INSTANCES = [
	{ name: 'proxmox', kind: 'proxmox' },
	{ name: 'unraid', kind: 'unraid' },
	{ name: 'pve-garage', kind: 'proxmox' },
	{ name: 'qbittorrent', kind: 'qbittorrent' }
];

test('plusieurs cartes du même type : chacune sa source, jamais deux fois la même', () => {
	// Sans `sources`, une carte à source unique lit la première déclarée pour son type.
	assert.equal(cardSource({ type: 'node' }, INSTANCES), 'proxmox');
	assert.equal(cardSource({ type: 'node', sources: ['unraid'] }, INSTANCES), 'unraid');
	// Une carte qui réunit plusieurs services n'a pas une source à elle.
	assert.equal(cardSource({ type: 'counters' }, INSTANCES), null);

	const desk = [{ type: 'node' }, { type: 'storage' }];
	assert.deepEqual(freeSources('node', desk, INSTANCES), ['unraid', 'pve-garage']);
	const two = [...desk, { type: 'node', sources: ['unraid'] }];
	assert.deepEqual(freeSources('node', two, INSTANCES), ['pve-garage']);
	// Pour changer la source d'une carte, la sienne ne compte pas : elle peut la garder.
	assert.deepEqual(freeSources('node', two, INSTANCES, 2), ['unraid', 'pve-garage']);
	// Une seule source qBittorrent : pas de deuxième carte Téléchargements.
	assert.deepEqual(freeSources('downloads', [{ type: 'downloads' }], INSTANCES), []);
});

test('enregistrer le plateau écrit la source d’une carte posée en plus', () => {
	const text = [
		'layouts:',
		'  desktop:',
		'    plateau: { cols: 60, rows: 40 }',
		'    widgets:',
		'      - { type: node, x: 0, y: 0, w: 16, h: 18 } # le nœud',
		''
	].join('\n');
	const saved = applyEdits(text, {
		layouts: {
			desktop: {
				plateau: { cols: 60, rows: 40 },
				widgets: [
					{ type: 'node', x: 0, y: 0, w: 16, h: 18 },
					{ type: 'node', x: 16, y: 0, w: 16, h: 18, sources: ['unraid'] }
				]
			}
		}
	});
	assert.match(saved, /- \{ type: node, x: 0, y: 0, w: 16, h: 18 \} # le nœud/);
	assert.match(saved, /- \{ type: node, sources: \[ unraid \], x: 16, y: 0, w: 16, h: 18 \}/);
});

test('une carte posée en plus nomme sa source, et a sa place dans l’ordre du téléphone', () => {
	const layout = { plateau: { cols: 60, rows: 40, guides: [] }, widgets: [] };
	const first = addToPlateau(layout, 'node');
	assert.ok(first);
	const second = /** @type {any} */ (addToPlateau(first, 'node', [], ['unraid']));
	assert.ok(second);
	assert.deepEqual(
		second.widgets.map((/** @type {any} */ widget) => widget.sources),
		[undefined, ['unraid']]
	);
	assert.equal(mobileKey(second.widgets[1]), 'node@unraid');

	// Sur téléphone, la carte Unraid passe avant celle de Proxmox si l'ordre le dit.
	const order = resolveLayout({ ...second, mobile: ['node@unraid', 'node'] }, DEFAULTS)
		.flatMap((column) => column.main)
		.sort((a, b) => a.order - b.order)
		.map((slot) => slot.dataKey);
	assert.deepEqual(order, ['node@unraid', 'node']);
	// Un ancien ordre par type range toujours les deux cartes.
	const legacy = resolveLayout({ ...second, mobile: ['node'] }, DEFAULTS).flatMap(
		(column) => column.main
	);
	assert.deepEqual(
		legacy.map((slot) => slot.order),
		[0, 0]
	);
});

test('plusieurs cartes Caméras : chacune ses caméras, la première vide montre le reste', () => {
	const widgets = [
		{ type: 'cameras' },
		{ type: 'cameras', id: 'cameras-2', options: { cams: ['jardin'] } },
		{ type: 'cameras', id: 'cameras-3' }
	];
	assert.deepEqual(cameraShare(widgets, 0), { taken: ['jardin'], rest: true });
	assert.deepEqual(cameraShare(widgets, 1), { taken: [], rest: false });
	// Une deuxième carte vide attend son choix : elle ne double pas la première.
	assert.deepEqual(cameraShare(widgets, 2), { taken: ['jardin'], rest: false });

	// Une deuxième carte Caméras sur la même source prend une identité à elle.
	const layout = { plateau: { cols: 60, rows: 40, guides: [] }, widgets: [] };
	const one = /** @type {any} */ (addToPlateau(layout, 'cameras'));
	const two = /** @type {any} */ (addToPlateau(one, 'cameras'));
	assert.deepEqual(
		two.widgets.map((/** @type {any} */ w) => w.id),
		[undefined, 'cameras-2']
	);
});

test('le choix des caméras d’une carte s’écrit, sans doubler celles d’une autre', () => {
	const text = [
		'layouts:',
		'  desktop:',
		'    plateau: { cols: 60, rows: 40 }',
		'    widgets:',
		'      - { type: cameras, x: 0, y: 0, w: 18, h: 9 } # entrée',
		'      - { type: cameras, id: cameras-2, options: { cams: [jardin] }, x: 18, y: 0, w: 18, h: 9 }',
		''
	].join('\n');
	const edit = {
		desk: 'main',
		layout: /** @type {const} */ ('desktop'),
		index: 0,
		cams: ['porte']
	};
	const saved = applyEdits(text, { cardCams: edit });
	assert.match(
		saved,
		/- \{ type: cameras, x: 0, y: 0, w: 18, h: 9, options: \{ cams: \[ porte \] \} \} # entrée/
	);
	assert.throws(() => applyEdits(text, { cardCams: { ...edit, cams: ['jardin'] } }), EditRefused);
	// Tout décocher rend la carte au reste : ses options disparaissent si elles sont vides.
	const cleared = applyEdits(text, { cardCams: { ...edit, index: 1, cams: [] } });
	assert.match(cleared, /- \{ type: cameras, id: cameras-2, x: 18, y: 0, w: 18, h: 9 \}/);
	// Une carte d'un autre type à cette place : rien n'est écrit.
	assert.throws(
		() => applyEdits(text.replace('type: cameras, x: 0', 'type: node, x: 0'), { cardCams: edit }),
		EditRefused
	);
});

test('une détection récente anime la carte de sa caméra seulement', () => {
	const cams = mapCameras(
		['porte', 'jardin'],
		[{ camera: 'jardin', label: 'person', start_time: 995 }],
		{
			now: 1000
		}
	);
	assert.deepEqual(
		cams.cams.map((cam) => [cam.id, cam.recent]),
		[
			['porte', false],
			['jardin', true]
		]
	);
});
