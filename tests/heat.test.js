import assert from 'node:assert/strict';
import { test } from 'node:test';
import { recentMean } from '#lib/format.js';
import { buildAlerts } from '#lib/providers/alerts.js';
import { HEAT_DEFAULTS, heatRule, judgeHeat, nextHeat } from '#lib/providers/heat.js';

const MIN = 60_000;
const rule = HEAT_DEFAULTS;

/** Les relevés successifs, une minute d'écart par défaut, et l'état actif après chacun. @param {number[]} temps */
function run(temps, step = MIN) {
	let state = { since: /** @type {number | null} */ (null), active: false };
	return temps.map((temp, i) => (state = nextHeat(state, temp, i * step, rule)).active);
}

test('température : les pointes d’un turbo sous le seuil ne déclenchent rien', () => {
	assert.deepEqual(run([82, 84, 83, 84, 82, 84], 20_000), [
		false,
		false,
		false,
		false,
		false,
		false
	]);
});

test('température : 2 min au seuil déclenchent ; une retombée sous le seuil remet le compte à zéro', () => {
	assert.deepEqual(run([85, 86, 88]), [false, false, true]);
	assert.deepEqual(run([86, 87, 84, 86, 86]), [false, false, false, false, false]);
	assert.deepEqual(run([86, 87, 84, 86, 86, 86]), [false, false, false, false, false, true]);
});

test('température : rétablie seulement sous 75 °C, pas en oscillant autour du seuil', () => {
	assert.deepEqual(run([90, 90, 90, 80, 76, 84, 75, 74]), [
		false,
		false,
		true,
		true,
		true,
		true,
		true,
		false
	]);
	// Une mesure absente ne change rien.
	const state = { since: 0, active: true };
	assert.equal(nextHeat(state, null, MIN, rule), state);
});

test('température : la règle vient de la section alerts, l’alerte du nœud suit le jugement', () => {
	assert.deepEqual(heatRule({}), { above: 85, minutes: 2, clear: 75 });
	assert.deepEqual(heatRule({ cpuTemp: 70 }), { above: 70, minutes: 2, clear: 69 });
	assert.deepEqual(heatRule({ cpuTemp: 95, cpuTempMinutes: 0, cpuTempClear: 80 }), {
		above: 95,
		minutes: 0,
		clear: 80
	});
	const metrics = [
		{ label: 'cpu temp', value: '86 °C', pct: 86, warn: true },
		{ label: 'swap', value: '2 %', pct: 2, warn: false }
	];
	const immediate = heatRule({ cpuTempMinutes: 0 });
	const first = judgeHeat('test-a', metrics, heatRule({}), 0);
	assert.equal(first?.[0].warn, false);
	assert.equal(buildAlerts({ metrics: first }).length, 0);
	const now = judgeHeat('test-b', metrics, immediate, 0);
	assert.deepEqual(
		buildAlerts({ metrics: now }).map((alert) => alert.title),
		['Nœud : alerte cpu temp']
	);
});

test('température : la moyenne des 5 dernières minutes, sans compter les minutes vides', () => {
	assert.equal(recentMean([60, 70, null, 80, 84, 86]), '80 °C');
	assert.equal(recentMean([null, 70]), null);
	assert.equal(recentMean(undefined), null);
});
