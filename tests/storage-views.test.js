import assert from 'node:assert/strict';
import test from 'node:test';
import * as v from 'valibot';
import { EditsSchema } from '../src/lib/config/schema.js';
import { applyEdits } from '../src/lib/config/write.js';
import {
	compositeParts,
	donutSectors,
	parseVolumeBytes,
	storageViewOf,
	summarizeVolumes
} from '../src/lib/widgets/storage/views.js';

test('storageViewOf : retourne bars par défaut ou si la valeur est inconnue', () => {
	assert.equal(storageViewOf(undefined), 'bars');
	assert.equal(storageViewOf({}), 'bars');
	assert.equal(storageViewOf({ view: 'inconnu' }), 'bars');
	assert.equal(storageViewOf({ view: 'donut' }), 'donut');
	assert.equal(storageViewOf({ view: 'bay' }), 'bay');
	assert.equal(storageViewOf({ view: 'silos' }), 'silos');
});

test('parseVolumeBytes : lit FR, EN, abrégé, préfixé et numérique', () => {
	const gib = 1024 ** 3;
	const tib = 1024 ** 4;
	assert.deepEqual(parseVolumeBytes({ value: '14,6 To / 20 To' }), {
		used: 14.6 * tib,
		total: 20 * tib
	});
	assert.deepEqual(parseVolumeBytes({ value: '14.5 / 22 TB' }), {
		used: 14.5 * tib,
		total: 22 * tib
	});
	assert.deepEqual(parseVolumeBytes({ value: 'Dégradé · 428 Go / 480 Go' }), {
		used: 428 * gib,
		total: 480 * gib
	});
	assert.deepEqual(parseVolumeBytes({ used: 500, total: 1000, value: 'ignoré' }), {
		used: 500,
		total: 1000
	});
	assert.deepEqual(parseVolumeBytes({ value: '58 % · usure 27 %' }), { used: null, total: null });
});

test('summarizeVolumes & donutSectors : garde une petite partition lisible et gère 1 seul volume', () => {
	const summary = summarizeVolumes([
		{ name: 'ILDTNAS', value: '14,6 To / 20 To', pct: 73 },
		{ name: 'local', value: '34 Go / 100 Go', pct: 34 }
	]);
	assert.equal(summary.hasBytes, true);
	assert.equal(summary.pct, 73);

	const sectors = donutSectors(summary.items);
	assert.equal(sectors.length, 2);
	// Le petit volume de 100 Go garde un secteur nettement visible (> 25°) grâce à total^0.45.
	assert.ok(sectors[1].end - sectors[1].start > 25);
	assert.ok(sectors[0].usedPath.length > 0);

	// Un seul volume : anneau complet sans coupure.
	const single = donutSectors(
		summarizeVolumes([{ name: 'root', value: '50 Go / 100 Go', pct: 50 }]).items
	);
	assert.equal(single[0].start, 0);
	assert.equal(single[0].end, 360);

	const parts = compositeParts(summary);
	assert.equal(parts.length, 2);
	assert.ok(parts[0].share > parts[1].share);
});

test('cardStorage : validation schéma et écriture YAML (pose, change, efface sur bars)', () => {
	const valid = v.safeParse(EditsSchema, {
		revision: 1,
		cardStorage: { desk: 'main', layout: 'desktop', index: 0, view: 'donut' }
	});
	assert.equal(valid.success, true);

	const invalid = v.safeParse(EditsSchema, {
		revision: 1,
		cardStorage: { desk: 'main', layout: 'desktop', index: 0, view: 'pie' }
	});
	assert.equal(invalid.success, false);

	const yaml = `providers:
  proxmox: { url: https://192.0.2.2:8006, node: pve, token: "\${PVE_TOKEN}" }
layouts:
  desktop:
    plateau: { cols: 48, rows: 24 }
    widgets:
      - { type: storage, x: 0, y: 0, w: 24, h: 12 }
`;

	const withDonut = applyEdits(yaml, {
		cardStorage: { desk: 'main', layout: 'desktop', index: 0, view: 'donut' }
	});
	assert.match(withDonut, /options: \{ view: donut \}/);

	const withSilos = applyEdits(withDonut, {
		cardStorage: { desk: 'main', layout: 'desktop', index: 0, view: 'silos' }
	});
	assert.match(withSilos, /options: \{ view: silos \}/);

	const backToBars = applyEdits(withSilos, {
		cardStorage: { desk: 'main', layout: 'desktop', index: 0, view: 'bars' }
	});
	assert.doesNotMatch(backToBars, /view:/);
	assert.doesNotMatch(backToBars, /options:/);
});
