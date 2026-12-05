import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	buildReport,
	periodOf,
	periodWords,
	reportIsEmpty,
	reportText
} from '#lib/history/report.js';
import { notifyRequest } from '#lib/notify/notify.js';

const at = (/** @type {number[]} */ ...parts) =>
	new Date(.../** @type {[number, number, number, number, number]} */ (parts)).getTime();
const MIN = 60_000;

test('bilan du mois : le mois d’avant, ses pannes, le réseau, la dispo et les causes reconnues', () => {
	const now = at(2026, 11, 1, 10, 0);
	const month = periodOf('monthly', now);
	assert.deepEqual(
		{ key: month.key, start: month.start, end: month.end },
		{ key: '2026-11', start: at(2026, 10, 1, 0, 0), end: at(2026, 11, 1, 0, 0) }
	);
	assert.equal(periodOf('monthly', at(2027, 0, 15, 12, 0)).key, '2026-12');
	/** @type {any[]} */
	const events = [
		{ t: at(2026, 9, 30, 10, 0), kind: 'open', id: 'svc:old', title: 'Vieux', severity: 'warning' },
		...[3, 10, 20].flatMap((day) => [
			{
				t: at(2026, 10, day, 10, 0),
				kind: 'open',
				id: 'svc:sonarr',
				title: 'Sonarr',
				severity: 'warning'
			},
			{
				t: at(2026, 10, day, 10, 40),
				kind: 'resolved',
				id: 'svc:sonarr',
				title: 'Sonarr',
				severity: 'warning'
			}
		]),
		{
			t: at(2026, 10, 15, 8, 0),
			kind: 'open',
			id: 'router:line',
			title: 'Ligne coupée',
			severity: 'critical'
		},
		{
			t: at(2026, 10, 15, 8, 14),
			kind: 'resolved',
			id: 'router:line',
			title: 'Ligne coupée',
			severity: 'critical'
		},
		{
			t: at(2026, 10, 29, 0, 0),
			kind: 'open',
			id: 'disk:sda',
			title: 'Disque sda',
			severity: 'critical'
		},
		{
			t: at(2026, 11, 1, 5, 0),
			kind: 'open',
			id: 'ups:eaton:power',
			title: 'Secteur',
			severity: 'critical'
		}
	];
	const report = buildReport(
		month,
		{
			items: [
				{ name: 'Sonarr', availability: 99.5 },
				{ name: 'Plex', availability: 100 },
				{ name: 'Neuf', availability: null }
			],
			events,
			boxes: [
				{ t: at(2026, 10, 3, 10, 1), signature: 'oom' },
				{ t: at(2026, 10, 10, 10, 1), signature: 'oom' },
				{ t: at(2026, 9, 1, 0, 0), signature: 'oom' }
			],
			latency: [{ name: 'INTERNET', ms: 12.4, jitter: 1.6, loss: 0 }],
			speed: null,
			stock: [{ source: 'pve', type: 'backups', level: 'warn', text: '2 en retard' }]
		},
		now
	);
	assert.equal(report.availability.overall, 99.75);
	assert.deepEqual(report.availability.worst, [{ name: 'Sonarr', availability: 99.5 }]);
	assert.equal(report.faults.count, 4);
	assert.equal(report.faults.critical, 1);
	// La plus longue d'abord : le disque, en panne depuis le 29 et jusqu'à la fin du mois.
	assert.deepEqual(
		report.faults.list.map(({ id, count, ms, ongoing }) => [id, count, ms, ongoing]),
		[
			['disk:sda', 1, 2 * 24 * 60 * MIN, true],
			['svc:sonarr', 3, 120 * MIN, false]
		]
	);
	assert.deepEqual(
		report.network.list.map(({ id, ms }) => [id, ms]),
		[['router:line', 14 * MIN]]
	);
	assert.equal(report.faults.signatures.length, 1);
	assert.equal(report.faults.signatures[0].count, 2);
	const text = reportText({ ...report, comment: 'Le disque sda est à changer.' });
	assert.match(text, /Disponibilité : 99,75 % \(2 services et invités\)/);
	assert.match(text, /Pannes : 4 alertes, dont 1 critique/);
	assert.match(text, /Sonarr : 3 fois, /);
	assert.match(text, /\(en cours\)/);
	assert.match(text, /Latence INTERNET : 12 ms, gigue 2 ms, pertes 0 %/);
	assert.match(text, /- pve : 2 en retard/);
	assert.match(text, /Commentaire : Le disque sda est à changer\.$/);
	assert.equal(reportIsEmpty(report), false);
	const empty = buildReport(
		month,
		{ items: [], events: [], boxes: [], latency: [], speed: null, stock: [] },
		now
	);
	assert.equal(reportIsEmpty(empty), true);
});

test('bilans : chaque rythme et sa période, la semaine partant du lundi', () => {
	/** @param {any} kind @param {number} now @param {number} [back] */
	const span = (kind, now, back) => {
		const { key, start, end } = periodOf(kind, now, back);
		return { key, start, end };
	};
	const saturday = at(2026, 11, 5, 12, 0);
	assert.deepEqual(span('weekly', saturday), {
		key: '2026-11-23',
		start: at(2026, 10, 23, 0, 0),
		end: at(2026, 10, 30, 0, 0)
	});
	assert.equal(periodOf('weekly', saturday, 0).key, '2026-11-30');
	assert.equal(periodOf('weekly', at(2026, 10, 30, 0, 30)).key, '2026-11-23');
	assert.equal(periodOf('weekly', at(2026, 10, 29, 23, 0)).key, '2026-11-16');
	assert.deepEqual(span('quarterly', saturday), {
		key: '2026-Q3',
		start: at(2026, 6, 1, 0, 0),
		end: at(2026, 9, 1, 0, 0)
	});
	assert.equal(periodOf('quarterly', saturday, 0).key, '2026-Q4');
	const newYear = at(2027, 0, 1, 10, 0);
	assert.equal(periodOf('quarterly', newYear).key, '2026-Q4');
	assert.equal(periodOf('semiannual', newYear).key, '2026-S2');
	assert.deepEqual(span('yearly', newYear), {
		key: '2026',
		start: at(2026, 0, 1, 0, 0),
		end: at(2027, 0, 1, 0, 0)
	});
	assert.deepEqual(periodWords('2026-Q4'), {
		kind: 'quarterly',
		label: 'le 4e trimestre 2026',
		title: 'Bilan du 4e trimestre 2026',
		short: 'T4 2026'
	});
	assert.equal(periodWords('2026-S1')?.title, 'Bilan du 1er semestre 2026');
	assert.equal(periodWords('2026-11-23')?.short, 'SEM. 23 NOV.');
	assert.equal(periodWords('2026-11')?.title, 'Bilan de novembre 2026');
	assert.equal(periodWords('2026-S3'), null);
	assert.equal(periodWords('../secret'), null);
});

test('bilan du mois : il part comme une notification, à la priorité la plus basse', () => {
	const batch = {
		opened: [],
		resolved: [],
		report: { title: 'Bilan de novembre 2026', text: 'Disponibilité : 100 %' }
	};
	const ntfy = notifyRequest({ kind: 'ntfy', url: 'https://ntfy.example.org/homelab' }, batch);
	assert.equal(ntfy.init.body, 'Disponibilité : 100 %');
	assert.equal(/** @type {any} */ (ntfy.init.headers).Priority, '3');
	const discord = JSON.parse(
		String(
			notifyRequest({ kind: 'discord', url: 'https://discord.example.org/hook' }, batch).init.body
		)
	);
	assert.deepEqual(
		discord.embeds.map((/** @type {any} */ embed) => [embed.title, embed.description]),
		[['Bilan de novembre 2026', 'Disponibilité : 100 %']]
	);
});
