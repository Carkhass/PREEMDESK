import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as v from 'valibot';
import { createStarterPanel, instrumentTag, panelDataKeys, tileDataKey } from '#lib/panels.js';
import { ConfigSchema, EditsSchema } from '#lib/config/schema.js';
import { applyEdits } from '#lib/config/write.js';

test('Panels LCD : étiquettes TAG//SOURCE sans espace et clés de données', () => {
	assert.equal(instrumentTag({ type: 'node', sources: ['pve-01'] }), 'HYPERVISEUR//PVE-01');
	assert.equal(instrumentTag({ type: 'switch', sources: ['sw-rack'] }), 'SWITCH//SW-RACK');
	assert.equal(instrumentTag({ type: 'network' }), 'ICE//DNS');
	assert.equal(instrumentTag({ type: 'clock' }), 'HORLOGE');
	assert.equal(instrumentTag({ type: 'node', label: 'cpu//rack' }), 'CPU//RACK');
	// Jamais d'espace autour de `//`.
	assert.doesNotMatch(instrumentTag({ type: 'node', sources: ['pve-01'] }), /\s\/\/|\/\/\s/);

	assert.equal(tileDataKey({ type: 'clock' }), null);
	assert.equal(tileDataKey({ type: 'node', sources: ['pve-garage'] }), 'node@pve-garage');

	const keys = panelDataKeys({
		alertFullscreen: true,
		pages: [
			{ tiles: [{ type: 'node', sources: ['pve-01'] }, { type: 'clock' }] },
			{ tiles: [{ type: 'switch' }, { type: 'node', sources: ['pve-01'] }] }
		]
	});
	assert.deepEqual(keys, ['node@pve-01', 'switch', 'alerts']);

	const noAlarmKeys = panelDataKeys({
		alertFullscreen: false,
		pages: [{ tiles: [{ type: 'clock' }, { type: 'switch' }] }]
	});
	assert.deepEqual(noAlarmKeys, ['switch']);
});

test('Panels LCD : createStarterPanel génère un panel valide selon les sources et évite les doublons', () => {
	const p1 = createStarterPanel('rack-2u', { proxmox: { url: 'https://192.0.2.1:8006' } });
	assert.equal(p1.id, 'rack-2u');
	assert.equal(p1.width, 1280);
	assert.equal(p1.height, 400);
	assert.equal(p1.pages[0].tiles.length, 5);

	const p2 = createStarterPanel('rack-2u', {}, ['rack-2u']);
	assert.equal(p2.id, 'rack-2u-2');

	const parsed = v.safeParse(ConfigSchema.entries.panels, [p1, p2]);
	assert.equal(parsed.success, true);

	// Deux panels avec le même id sont refusés par le schéma.
	const dup = v.safeParse(ConfigSchema.entries.panels, [p1, p1]);
	assert.equal(dup.success, false);
});

test('Panels LCD : écriture et suppression dans le YAML via applyEdits', () => {
	const base = `title: MY//HOMELAB\nlayouts:\n  desktop:\n    plateau: { cols: 48, rows: 24 }\n    widgets:\n      - { type: services, x: 0, y: 0, w: 24, h: 12 }\n`;
	const panel = {
		id: 'rack-2u',
		name: 'Rack 2U',
		width: 1280,
		height: 400,
		cols: 5,
		rows: 1,
		header: false,
		arrows: true,
		rotate: 20,
		alertFullscreen: true,
		shift: true,
		gaugeStyle: 'neon',
		pages: [
			{
				name: 'Infra',
				tiles: [
					{
						type: 'node',
						sources: ['pve-01'],
						colSpan: 2,
						rowSpan: 1,
						cpu: 'scope',
						ram: 'matrix',
						stacked: true
					},
					{ type: 'ups', view: 'ring', colSpan: 1, rowSpan: 1 },
					{ type: 'switch', view: 'compact', colSpan: 1, rowSpan: 1 },
					{ type: 'router', gaugeStyle: 'segments', colSpan: 1, rowSpan: 1 },
					{ type: 'clock', colSpan: 1, rowSpan: 1 }
				]
			}
		]
	};

	const check = v.safeParse(EditsSchema, { revision: 1, panels: [panel] });
	assert.equal(check.success, true);

	const written = applyEdits(base, { panels: [panel] });
	assert.match(written, /panels:/);
	assert.match(written, /id: rack-2u/);
	assert.match(written, /rotate: 20/);
	assert.match(written, /gaugeStyle: neon/);
	assert.match(written, /cpu: scope/);
	assert.match(written, /ram: matrix/);
	assert.match(written, /stacked: true/);
	assert.match(written, /view: ring/);
	assert.match(written, /view: compact/);
	assert.match(written, /gaugeStyle: segments/);
	assert.match(written, /colSpan: 2/);
	// Les défauts implicites ne surchargent pas le YAML.
	assert.doesNotMatch(written, /header: false/);
	assert.doesNotMatch(written, /rowSpan: 1/);

	const cleared = applyEdits(written, { panels: [] });
	assert.doesNotMatch(cleared, /panels:/);
});
