import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	barSpan,
	barState,
	spanWords,
	stepWords,
	timeTicks
} from '#lib/widgets/alerts/history-format.js';

const HOUR = 3_600_000;
const NOW = new Date(2026, 10, 24, 10, 54).getTime();

test('Historique : chaque barre couvre sa part de la durée, la dernière finit maintenant', () => {
	assert.deepEqual(barSpan(95, 96, 24, NOW), { from: NOW - 15 * 60_000, to: NOW });
	assert.equal(barSpan(0, 96, 24, NOW).from, NOW - 24 * HOUR);
	assert.equal(stepWords((24 * HOUR) / 96), '15 min');
	assert.equal(stepWords((168 * HOUR) / 96), '1 h 45');
	assert.equal(stepWords((720 * HOUR) / 96), '7 h 30');
	assert.equal(stepWords((8760 * HOUR) / 96), '3,8 j');
});

test('Historique : une échelle de temps lisible pour chaque durée', () => {
	const day = timeTicks(24, NOW);
	assert.equal(day.length, 8);
	for (const tick of day) {
		assert.ok(tick.left > 0 && tick.left < 1);
		assert.equal(new Date(tick.at).getHours() % 3, 0);
		assert.equal(new Date(tick.at).getMinutes(), 0);
	}
	assert.equal(timeTicks(168, NOW).length, 7);
	assert.equal(timeTicks(720, NOW).length, 6);
	const year = timeTicks(8760, NOW);
	assert.ok(year.length >= 11 && year.length <= 12);
	assert.ok(year.every((tick) => new Date(tick.at).getDate() === 1));
});

test('Historique : une tranche en mots, son état au pire', () => {
	const span = barSpan(95, 96, 24, NOW);
	assert.match(spanWords(span, 24), /^\d{2}:\d{2} – \d{2}:\d{2}$/);
	assert.match(spanWords(barSpan(0, 96, 168, NOW), 168), /^\d{2}\/\d{2} \d{2}:\d{2} – /);
	assert.match(spanWords(barSpan(0, 96, 8760, NOW), 8760), /^\d{2}\/\d{2} – \d{2}\/\d{2}$/);
	assert.equal(barState(null), 'none');
	assert.equal(barState({ down: 0.1, warn: 1, maint: 0 }), 'down');
	assert.equal(barState({ down: 0, warn: 0, maint: 1 }), 'maint');
	assert.equal(barState({ down: 0, warn: 0, maint: 0 }), 'up');
});
