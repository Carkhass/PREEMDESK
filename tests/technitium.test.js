import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mapNetwork } from '#lib/providers/network.js';
import { createTechnitium, mapTechnitium } from '#lib/providers/technitium.js';
import technitium from '#lib/sources/technitium.js';

test('Technitium : ses chiffres s’additionnent à ceux des autres filtres de la carte réseau', () => {
	const filter = mapTechnitium(
		{ stats: { totalQueries: 1000, totalBlocked: 250 } },
		{ version: '13.6', enableBlocking: true }
	);
	assert.deepEqual(
		[filter.version, filter.protection, filter.queries, filter.blocked],
		['13.6', true, 1000, 250]
	);
	const network = mapNetwork({ hasTunnel: false, filters: [filter] });
	assert.equal(network.metrics['technitium.blocked'], '25.0% bloquées');
	assert.equal(network.state, 'secure');
	// Muet : en défaut, sans chiffre inventé.
	const silent = mapTechnitium(undefined, undefined);
	assert.deepEqual([silent.reachable, silent.protection, silent.queries], [false, null, null]);
});

test('Technitium : jeton dans l’adresse ; un jeton refusé, qui répond pourtant 200, ne passe pas', async () => {
	/** @type {string[]} */
	const asked = [];
	const json = async (/** @type {string} */ url) => {
		asked.push(url);
		return url.includes('stats')
			? { status: 'ok', response: { stats: { totalQueries: 10, totalBlocked: 1 } } }
			: { status: 'invalid-token' };
	};
	const filter = await createTechnitium({ url: 'http://192.0.2.10:5380/', key: 'a b' }, json)();
	assert.equal(filter.queries, 10);
	assert.equal(filter.protection, null);
	assert.ok(
		asked.every(
			(url) => url.startsWith('http://192.0.2.10:5380/api/') && url.endsWith('token=a%20b')
		)
	);
	assert.equal(technitium.accept?.('{"status":"invalid-token"}')?.message, 'jeton refusé');
	assert.equal(technitium.accept?.('{"status":"ok","response":{}}'), null);
});
