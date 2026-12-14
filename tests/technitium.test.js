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

test('Technitium : l’heure en cours, que LastDay laisse vide, s’ajoute par les minutes de LastHour', () => {
	// Relevé sur un vrai Technitium : la dernière case de LastDay reste à 0 tant que l'heure n'est pas finie.
	const day = {
		stats: { totalQueries: 500, totalBlocked: 40 },
		mainChartData: {
			labels: ['2026-12-14T22:00:00.0000000Z', '2026-12-14T23:00:00.0000000Z'],
			datasets: [
				{ label: 'Total', data: [500, 0] },
				{ label: 'Blocked', data: [40, 0] }
			]
		}
	};
	const hour = {
		mainChartData: {
			labels: [
				'2026-12-14T22:59:00.0000000Z',
				'2026-12-14T23:00:00.0000000Z',
				'2026-12-14T23:01:00.0000000Z'
			],
			datasets: [
				{ label: 'Total', data: [7, 10, 4] },
				{ label: 'Blocked', data: [1, 3, 2] }
			]
		}
	};
	const filter = mapTechnitium(day, {}, hour);
	// La minute de 22:59 est déjà dans la case de 22 h : seules 23:00 et 23:01 s'ajoutent.
	assert.deepEqual([filter.queries, filter.blocked], [514, 45]);
	// Case de l'heure déjà remplie : rien en double.
	day.mainChartData.datasets[0].data[1] = 14;
	assert.equal(mapTechnitium(day, {}, hour).queries, 500);
});
