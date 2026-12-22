import assert from 'node:assert/strict';
import test from 'node:test';
import { blockColumns, columnsIn, guestColumns } from '#lib/widgets/guests/columns.js';

const guests = (/** @type {Record<string, number>} */ hosts) =>
	Object.entries(hosts).flatMap(([host, n]) =>
		Array.from({ length: n }, (_, i) => ({ host, id: `${host}${i}` }))
	);
const shape = (/** @type {any[][]} */ columns) =>
	columns.map((blocks) => blocks.map(({ title, guests }) => `${title ?? ''}:${guests.length}`));

test('invités : le nombre de colonnes suit la largeur', () => {
	// Le contenu d'une carte de n cases : 1,5 rem par case, moins l'écart et les marges.
	const inCells = (/** @type {number} */ n) => columnsIn(n * 1.5 - 0.75 - 2.2);
	assert.deepEqual([10, 17, 33, 34, 49, 51, 68].map(inCells), [1, 1, 1, 2, 2, 3, 4]);
	assert.equal(columnsIn(0), 1);
});

test('invités : colonnes équilibrées, un hôte coupé reprend son titre', () => {
	const three = guests({ a: 7, b: 3, c: 2 });
	assert.deepEqual(shape(guestColumns(three, 2, { titled: true })), [['a:7'], ['b:3', 'c:2']]);
	assert.deepEqual(shape(guestColumns(guests({ a: 4 }), 2, { titled: true })), [['a:2'], ['a:2']]);
	assert.deepEqual(shape(guestColumns(guests({ a: 3 }), 2)), [[':2'], [':1']]);
	assert.deepEqual(
		guestColumns(guests({ a: 3 }), 2)
			.flat()
			.flatMap((block) => block.guests.map((guest) => guest.id)),
		['a0', 'a1', 'a2']
	);
	// Une seule colonne : tout, dans l'ordre ; jamais plus de colonnes que d'invités ; sans invité, rien ne casse.
	assert.deepEqual(shape(guestColumns(three, 1, { titled: true })), [['a:7', 'b:3', 'c:2']]);
	assert.equal(guestColumns(guests({ a: 1 }), 4).length, 1);
	assert.deepEqual(guestColumns([], 2, { offline: 1 }), [[]]);
});

test('stockage : des socles entiers, dans l’ordre, en colonnes équilibrées', () => {
	assert.deepEqual(blockColumns([10, 4, 5], 2), [[0], [1, 2]]);
	assert.deepEqual(blockColumns([4, 5, 10], 2), [[0, 1], [2]]);
	assert.deepEqual(blockColumns([4, 5, 10], 1), [[0, 1, 2]]);
	assert.deepEqual(blockColumns([4], 3), [[0]]);
	assert.deepEqual(blockColumns([], 2), [[]]);
});
