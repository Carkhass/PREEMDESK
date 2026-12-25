import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	canRedoHistory,
	canUndoHistory,
	createHistory,
	recordChange,
	redoHistory,
	undoHistory
} from '#lib/widgets/history.js';

test('historique Ctrl+Z / Ctrl+Y isole par clé, ignore les no-ops et gère rétablir', () => {
	let h = createHistory();
	const key = 'desk1:desktop';
	const s0 = { widgets: [{ type: 'services', x: 0, y: 0, w: 4, h: 4 }] };
	const s1 = { widgets: [{ type: 'services', x: 1, y: 0, w: 4, h: 4 }] };
	const s2 = { widgets: [{ type: 'services', x: 1, y: 1, w: 5, h: 4 }] };

	assert.equal(canUndoHistory(h, key), false);
	h = recordChange(h, key, s0, s0);
	assert.equal(canUndoHistory(h, key), false);

	h = recordChange(h, key, s0, s1);
	h = recordChange(h, key, s1, s2);
	assert.equal(canUndoHistory(h, key), true);
	assert.equal(canRedoHistory(h, key), false);

	const u1 = undoHistory(h, key, s2);
	assert.ok(u1);
	assert.deepEqual(u1.value, s1);
	h = u1.state;
	assert.equal(canRedoHistory(h, key), true);

	const u2 = undoHistory(h, key, s1);
	assert.ok(u2);
	assert.deepEqual(u2.value, s0);
	h = u2.state;
	assert.equal(canUndoHistory(h, key), false);

	const r1 = redoHistory(h, key, s0);
	assert.ok(r1);
	assert.deepEqual(r1.value, s1);
	h = r1.state;

	// Une nouvelle modification vide la pile future.
	const s3 = { widgets: [] };
	h = recordChange(h, key, s1, s3);
	assert.equal(canRedoHistory(h, key), false);
});
