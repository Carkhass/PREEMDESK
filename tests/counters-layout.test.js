import assert from 'node:assert/strict';
import { test } from 'node:test';
import { counterColumns } from '#lib/widgets/counters/columns.js';

test('counters: une ligne, une colonne ou une grille selon la forme de la carte', () => {
	assert.equal(counterColumns(5, 1400, 120), 5);
	assert.equal(counterColumns(5, 260, 700), 1);
	assert.equal(counterColumns(5, 637, 480), 2);
	assert.equal(counterColumns(6, 1200, 400), 3);
	assert.equal(counterColumns(1, 600, 400), 1);
	assert.equal(counterColumns(4, 0, 0), 4);
});
