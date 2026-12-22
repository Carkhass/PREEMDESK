import assert from 'node:assert/strict';
import test from 'node:test';
import { columnsIn, guestColumns } from '#lib/widgets/guests/columns.js';

const guests = (/** @type {Record<string, number>} */ hosts) =>
	Object.entries(hosts).flatMap(([host, n]) =>
		Array.from({ length: n }, (_, i) => ({ host, id: `${host}${i}` }))
	);
const shape = (/** @type {any[][]} */ columns) =>
	columns.map((column) =>
		column
			.map(({ title, guest }) => (title === null ? guest.id : `[${title}]${guest.id}`))
			.join(' ')
	);

test('invités : le nombre de colonnes suit la largeur', () => {
	// Le contenu d'une carte de n cases : 1,5 rem par case, moins l'écart et les marges.
	const inCells = (/** @type {number} */ n) => columnsIn(n * 1.5 - 0.75 - 2.2);
	assert.deepEqual([10, 17, 33, 34, 49, 51, 68].map(inCells), [1, 1, 1, 2, 2, 3, 4]);
	assert.equal(columnsIn(0), 1);
});

test('invités : colonnes équilibrées, un hôte coupé reprend son titre', () => {
	const three = guests({ a: 7, b: 3, c: 2 });
	assert.deepEqual(
		guestColumns(three, 2, { titled: true }).map((column) => column.length),
		[7, 5]
	);
	assert.deepEqual(shape(guestColumns(guests({ a: 4 }), 2, { titled: true })), [
		'[a]a0 a1',
		'[a]a2 a3'
	]);
	assert.deepEqual(shape(guestColumns(guests({ a: 3 }), 2)), ['a0 a1', 'a2']);
	// Une seule colonne : tout, dans l'ordre ; jamais plus de colonnes que d'invités ; sans invité, rien ne casse.
	assert.equal(guestColumns(three, 1, { titled: true })[0].length, 12);
	assert.equal(guestColumns(guests({ a: 1 }), 4).length, 1);
	assert.deepEqual(guestColumns([], 2, { offline: 1 }), [[]]);
});
