import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardSource, freeSources, mobileKey } from '#lib/config/instances.js';
import { DEFAULTS } from '#lib/theme/appearance.js';
import { resolveLayout } from '#lib/widgets/layout.js';
import { addToPlateau } from '#lib/widgets/plateau.js';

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
