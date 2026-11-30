import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clipRange, mapTimeline, MAX_CLIP_SECONDS } from '#lib/providers/frigate.js';
import { replayAt, reviewReplay, stepReview } from '#lib/widgets/cameras/timeline.js';

test('chronologie : segments fusionnés en plages, alertes rangées, une en cours finit maintenant', () => {
	const from = 1000;
	const to = 5000;
	const recordings = [
		{ start_time: 2010.4, end_time: 2020 },
		{ start_time: 990, end_time: 1010 }, // déborde avant la fenêtre : rognée
		{ start_time: 2000, end_time: 2010 },
		{ start_time: 2021.5, end_time: 2030 }, // 1,5 s d'écart : la même plage
		{ start_time: 3000, end_time: 3010 },
		{ start_time: 6000, end_time: 6010 } // après la fenêtre
	];
	const reviews = [
		{
			id: 'b',
			start_time: 3001.6,
			end_time: null,
			severity: 'detection',
			data: { objects: ['cat'] }
		},
		{
			id: 'a',
			start_time: 2005.2,
			end_time: 2012.9,
			severity: 'alert',
			data: { objects: ['person', 'dog'] }
		},
		{ id: 'old', start_time: 100, end_time: 200, severity: 'alert', data: {} }
	];
	const timeline = mapTimeline(reviews, recordings, from, to);
	assert.deepEqual(timeline.spans, [
		[1000, 1010],
		[2000, 2030],
		[3000, 3010]
	]);
	assert.deepEqual(timeline.reviews, [
		{ id: 'a', start: 2005, end: 2013, severity: 'alert', label: 'person, dog' },
		{ id: 'b', start: 3001, end: 5000, severity: 'detection', label: 'cat' }
	]);
	assert.deepEqual(mapTimeline(null, undefined, from, to), { from, to, spans: [], reviews: [] });
});

test('chronologie : un clip tient entre une seconde et dix minutes, dans les dernières 24 h', () => {
	const now = 100_000;
	assert.deepEqual(clipRange('99000.4', '99060.2', now), { start: 99000, end: 99061 });
	assert.equal(clipRange(99000, 99000, now), null);
	assert.equal(clipRange(90000, 90000 + MAX_CLIP_SECONDS + 1, now), null);
	assert.equal(clipRange('x', 99060, now), null);
	assert.equal(clipRange(now + 120, now + 180, now), null);
	assert.equal(clipRange(now - 3 * 86400, now - 3 * 86400 + 60, now), null);
});

test('chronologie : un clic revoit l’alerte proche, sinon une minute enregistrée, sinon rien', () => {
	const timeline = {
		from: 0,
		to: 10_000,
		spans: /** @type {[number, number][]} */ ([
			[1000, 1200],
			[5000, 5030]
		]),
		reviews: [
			{
				id: 'a',
				start: 1100,
				end: 1120,
				severity: /** @type {const} */ ('alert'),
				label: 'person'
			},
			{
				id: 'b',
				start: 5005,
				end: 5010,
				severity: /** @type {const} */ ('detection'),
				label: 'cat'
			}
		]
	};
	assert.deepEqual(replayAt(timeline, 1130, 30), {
		id: 'a',
		label: 'person',
		start: 1095,
		end: 1125
	});
	assert.deepEqual(replayAt(timeline, 1010, 30), { start: 1010, end: 1070, label: '' });
	assert.deepEqual(replayAt(timeline, 4990, 30), { id: 'b', label: 'cat', start: 5000, end: 5015 });
	assert.deepEqual(replayAt(timeline, 4975, 25), { start: 5000, end: 5030, label: '' });
	assert.equal(replayAt(timeline, 3000, 30), null);
	// Précédente et suivante : sans revue, la plus récente ; puis de proche en proche.
	assert.equal(stepReview(timeline, null, -1)?.id, 'b');
	assert.equal(stepReview(timeline, reviewReplay(timeline.reviews[1]), -1)?.id, 'a');
	assert.equal(stepReview(timeline, reviewReplay(timeline.reviews[1]), 1), null);
	assert.equal(stepReview(timeline, { start: 1010, end: 1070, label: '' }, 1)?.id, 'a');
	assert.equal(stepReview(timeline, { start: 1010, end: 1070, label: '' }, -1), null);
});
