import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createArchive } from '#lib/history/archive.js';
import { emptyLog, logAlerts } from '#lib/history/alert-log.js';
import {
	availability,
	combineBars,
	formatRate,
	overallAvailability,
	maintainAlerts,
	maintenanceEnd,
	maintenanceOf,
	parseWhen,
	uptimeItems,
	uptimeSample
} from '#lib/history/uptime.js';

/** @param {string} text */
const at = (text) => new Date(/** @type {number} */ (parseWhen(text)));

test('dispo : maintenance ponctuelle ou hebdomadaire, par nom ou pour tout', () => {
	const windows = [
		{
			name: 'MAJ',
			services: ['Home Assistant'],
			from: '2026-11-30 02:00',
			to: '2026-11-30 04:00'
		},
		{ name: 'Nuit', days: ['sun'], hours: '23-1' }
	];
	assert.equal(maintenanceOf(windows, ['home-assistant'], at('2026-11-30 03:00'))?.name, 'MAJ');
	assert.equal(maintenanceOf(windows, ['plex'], at('2026-11-30 03:00')), null, 'pas nommé');
	assert.equal(maintenanceOf(windows, ['home-assistant'], at('2026-11-30 04:00')), null, 'fini');
	// Le 29 nov. 2026 est un dimanche : 23 h 30 ce jour-là, et 0 h 30 le lundi qui suit, comptent.
	assert.equal(maintenanceOf(windows, ['plex'], at('2026-11-29 23:30'))?.name, 'Nuit');
	assert.equal(maintenanceOf(windows, ['plex'], at('2026-11-30 00:30'))?.name, 'Nuit');
	assert.equal(maintenanceOf(windows, ['plex'], at('2026-11-30 23:30')), null, 'lundi soir');
	assert.equal(maintenanceEnd(windows[1], at('2026-11-29 23:30')), parseWhen('2026-11-30 01:00'));
	assert.equal(parseWhen('30/11/2026'), null);
});

test('dispo : tuiles et invités, la maintenance à part, le taux sur le temps surveillé', () => {
	const items = uptimeItems(
		[
			{ name: 'Plex', state: 'up' },
			{ name: 'Radarr', state: 'warn' },
			{ name: 'MeTube', state: 'off' },
			{ name: 'AdGuard', state: 'off' }
		],
		[
			{
				source: 'pve',
				guests: [
					{ id: '100', name: 'vm', status: 'running' },
					{ id: '101', name: 'old', status: 'stopped' },
					{ id: '102', name: 'off', status: 'stopped' },
					{ id: '103', name: 'adguard', status: 'stopped' },
					{ id: '104', name: 'lab-node', status: 'stopped' }
				]
			}
		],
		{
			switchedOff: ['102', 'guest:adguard', 'service:AdGuard', 'lab'],
			nodes: [{ id: 'lab', guest: '104' }]
		}
	);
	assert.deepEqual(
		items.map((item) => `${item.id}:${item.state}`),
		[
			'service-plex:up',
			'service-radarr:warn',
			'service-metube:down',
			'guest-pve-100:up',
			'guest-pve-101:down'
		]
	);
	assert.deepEqual(uptimeSample('down', true), { down: 0, warn: 0, maint: 1 });
	assert.deepEqual(uptimeSample('warn', false), { down: 0, warn: 1, maint: 0 });
	// Un quart du temps en maintenance, un quart en panne : un tiers du temps surveillé.
	const rate = availability({ down: 0.25, warn: 0, maint: 0.25, known: 4 });
	assert.equal(Math.round(/** @type {number} */ (rate)), 67);
	assert.equal(availability({ down: 0, warn: 0, maint: 1, known: 4 }), null);
	assert.equal(availability({ down: 0, warn: 0, maint: 0, known: 0 }), null);
});

test('dispo : la moyenne d’une durée ne compte que les tranches relevées', () => {
	const archive = createArchive(['down', 'warn', 'maint']);
	const t0 = 1_800_000_000;
	archive.add(t0, { down: 1, warn: 0, maint: 0 });
	archive.add(t0 + 60, { down: 0, warn: 0, maint: 0 });
	archive.add(t0 + 600, { down: 0, warn: 0, maint: 0 });
	const mean = archive.mean(1, t0 + 700);
	assert.equal(mean.known, 3);
	assert.equal(Math.round(mean.down * 100), 33);
});

test('journal des alertes : naissance, aggravation, retour ; la maintenance fait taire', () => {
	const now = /** @type {number} */ (parseWhen('2026-11-30 03:00'));
	const plex = { id: 'service:Plex', title: 'Plex' };
	let { log } = logAlerts(emptyLog(), [{ ...plex, severity: 'warning' }], now);
	({ log } = logAlerts(log, [{ ...plex, severity: 'critical' }], now + 60_000));
	({ log } = logAlerts(log, [], now + 120_000));
	assert.deepEqual(
		log.events.map((event) => event.kind),
		['open', 'worse', 'resolved']
	);
	assert.equal(log.events[2].durationMs, 120_000);

	const quiet = maintainAlerts(
		[{ id: 'source:radarr', title: 'Radarr', severity: 'warning' }],
		[{ name: 'MAJ', services: ['radarr'], from: '2020-01-01 00:00' }],
		now
	);
	assert.equal(quiet[0].maintenance, 'MAJ');
	assert.ok(/** @type {number} */ (quiet[0].muted) > now);
	assert.equal(logAlerts(emptyLog(), quiet, now).log.events.length, 0);
});

test('dispo : une bande commune au pire état, un taux global lisible', () => {
	const a = { bars: [null, { down: 0, warn: 1, maint: 0 }], availability: 100 };
	const b = { bars: [null, { down: 1, warn: 0, maint: 0 }], availability: 98 };
	assert.deepEqual(combineBars([a, b]), [null, { down: 1, warn: 1, maint: 0 }]);
	assert.equal(overallAvailability([a, b, { availability: null }]), 99);
	assert.equal(formatRate(99.996), '100 %');
	assert.equal(formatRate(99.956), '99,95 %');
	assert.equal(formatRate(87.36), '87,3 %');
	assert.equal(formatRate(null), '—');
});
