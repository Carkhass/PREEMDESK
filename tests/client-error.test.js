import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clientErrorLine, clientReport, isNoise } from '#lib/client-error.js';

test('erreur du navigateur : une ligne de journal propre, la pile en retrait', () => {
	const error = new TypeError('Cannot read properties of undefined (reading "slot")');
	error.stack = `TypeError: ${error.message}\n    at LabelsView (app.js:12:3)\n    at render (app.js:40:1)`;
	const report = clientReport(error, 'b1', { pathname: '/', search: '?desk=pouls&zone=lan' });
	assert.deepEqual(Object.keys(report), ['message', 'stack', 'path', 'desk', 'build']);
	assert.equal(report.desk, 'pouls');
	const line = /** @type {string} */ (clientErrorLine(report, 'b1'));
	assert.equal(line.split('\n')[0], `[navigateur] ${error.message} (/ · desk pouls)`);
	assert.equal(line.split('\n')[1], '    at LabelsView (app.js:12:3)');
	// Une page d'avant un redéploiement le dit.
	assert.match(/** @type {string} */ (clientErrorLine(report, 'b2')), /version antérieure/);
});

test('erreur du navigateur : rien d’injecté dans le journal, rien sans message', () => {
	const line = clientErrorLine({ message: 'a\nb\u001b[31m', path: '/x\r\n[preemdesk] faux' }, 'b');
	assert.equal(line?.split('\n').length, 1);
	assert.doesNotMatch(/** @type {string} */ (line), /\u001b/);
	assert.equal(clientErrorLine({ message: '' }, 'b'), null);
	assert.equal(clientErrorLine(null, 'b'), null);
	assert.equal(clientErrorLine({ message: 'x'.repeat(1000) }, 'b')?.length, 300 + 17);
});

test('erreur du navigateur : le bruit ne part pas, une page périmée si', () => {
	assert.equal(
		isNoise(new Error('ResizeObserver loop completed with undelivered notifications.')),
		true
	);
	assert.equal(isNoise(new TypeError('Failed to fetch')), true);
	assert.equal(isNoise(Object.assign(new Error('x'), { name: 'AbortError' })), true);
	assert.equal(
		isNoise(new TypeError('Failed to fetch dynamically imported module: /_app/x.js')),
		false
	);
	assert.equal(isNoise(new TypeError('Cannot read properties of undefined')), false);
});
