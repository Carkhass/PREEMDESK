import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextLasting } from '#lib/providers/lasting.js';

const MINUTE = 60_000;
const RULE = { afterMs: 5 * MINUTE, clearMs: 10 * MINUTE };

/** @param {[number, boolean][]} reads minute, en défaut. */
function run(reads) {
	/** @type {import('#lib/providers/lasting.js').Lasting} */
	let state = null;
	return reads.map(([at, failing]) => {
		state = nextLasting(state, failing, at * MINUTE, RULE);
		return Boolean(state?.active);
	});
}

test('défaut durable : court, ou coupé avant son délai, il ne compte pas', () => {
	const reads = run([
		[0, true],
		[4, true],
		[4.5, false],
		[5, true],
		[9, true]
	]);
	assert.ok(!reads.includes(true));
});

test('défaut durable : une reprise isolée ne le lève pas, dix minutes sans accroc si', () => {
	assert.deepEqual(
		run([
			[0, true],
			[5, true],
			[6, false],
			[12, true],
			[13, false],
			[21, false],
			[22, false],
			[23, true]
		]),
		[false, true, true, true, true, true, false, false]
	);
});
