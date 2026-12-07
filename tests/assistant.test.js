import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMask } from '#lib/assistant/mask.js';
import { allowedAt, levelOf, notesFor, repoOf, slim } from '#lib/assistant/reads.js';
import { DIAGNOSE_AFTER_MS, dueDiagnoses } from '#lib/assistant/diagnose.js';

test('assistant : le masque garde ses pseudonymes d’un appel à l’autre, et les rend à l’affichage', () => {
	const mask = createMask({ hosts: ['nas.example.org'], secrets: ['s3cr3t-value'] });
	const first = mask.text('sonarr sur 10.0.0.5 (nas.example.org), clé s3cr3t-value');
	const second = mask.value({ '10.0.0.5': ['10.0.0.9', 'Bearer abcdefghijkl'], n: 3 });
	assert.equal(first, 'sonarr sur HÔTE-1 (DOMAINE-1), clé [MASQUÉ]');
	assert.deepEqual(second, { 'HÔTE-1': ['HÔTE-2', 'Bearer [MASQUÉ]'], n: 3 });
	assert.equal(
		mask.restore('Redémarre HÔTE-2 puis ouvre DOMAINE-1.'),
		'Redémarre 10.0.0.9 puis ouvre nas.example.org.'
	);
	// Un modèle chez soi (TOUT) voit les noms, jamais les secrets.
	const home = createMask({
		hosts: ['nas.example.org'],
		secrets: ['s3cr3t-value'],
		pseudonyms: false
	});
	assert.equal(home.text('10.0.0.5 s3cr3t-value'), '10.0.0.5 [MASQUÉ]');
	// Domaines dynamiques multi-segments : `monlab.duckdns.org` ne masque pas tout `duckdns.org`.
	const dyn = createMask({ hosts: ['nas.monlab.duckdns.org', 'box.maison.freeboxos.fr'] });
	assert.equal(
		dyn.text('nas.monlab.duckdns.org et autre.duckdns.org, box.maison.freeboxos.fr'),
		'DOMAINE-1 et autre.duckdns.org, DOMAINE-2'
	);
});

test('assistant : niveaux, du plus prudent au plus large', () => {
	assert.equal(levelOf('logs'), 'logs');
	assert.equal(levelOf('tout'), 'facts');
	assert.ok(allowedAt({ level: 'facts' }, 'facts'));
	assert.ok(!allowedAt({ level: 'logs' }, 'facts'));
	assert.ok(allowedAt({ level: 'logs' }, 'all'));
});

test('assistant : une carte allégée pour un modèle', () => {
	const out = slim({
		name: 'pve',
		href: 'https://pve.example.org',
		ramHistory: Array.from({ length: 60 }, (_, i) => i),
		cores: [1, 2, 3],
		points: Array.from({ length: 20 }, (_, i) => [i, i === 19 ? null : i * 2]),
		t: Date.UTC(2026, 11, 4, 3, 11),
		rows: Array.from({ length: 45 }, (_, i) => ({ i }))
	});
	assert.equal(out.href, undefined);
	assert.deepEqual(out.ramHistory, { points: 60, min: 0, max: 59, last: 59 });
	assert.deepEqual(out.cores, [1, 2, 3]);
	assert.deepEqual(out.points, { points: 20, min: 0, max: 36, last: 36 });
	assert.equal(out.t, '2026-12-04T03:11:00.000Z');
	assert.equal(out.rows.length, 41);
	assert.equal(out.rows.at(-1), '… et 5 de plus');
});

test('assistant : notes de version, celle qui tourne et les suivantes', () => {
	assert.equal(repoOf('https://github.com/example/app.git'), 'example/app');
	assert.equal(repoOf('https://gitlab.com/example/app'), null);
	const releases = ['v1.6.0', 'v1.5.0', 'v1.4.2', 'v1.4.1'].map((tag) => ({
		tag_name: tag,
		body: `notes ${tag}`
	}));
	const notes = notesFor(releases, '1.4.2');
	assert.deepEqual(
		[notes.found, notes.newer, notes.releases.map((release) => release.tag)],
		[true, 2, ['v1.6.0', 'v1.5.0', 'v1.4.2']]
	);
	// Une empreinte ou `latest` : la dernière parue seule.
	const unknown = notesFor(releases, 'a1b2c3d');
	assert.deepEqual(
		[unknown.found, unknown.releases.map((release) => release.tag)],
		[false, ['v1.6.0']]
	);
});

test('assistant : diagnostic automatique, la panne critique qui dure, une fois, trois par jour', () => {
	const now = new Date(2026, 11, 6, 15, 0).getTime();
	const old = now - DIAGNOSE_AFTER_MS;
	/** @param {string} id @param {object} [more] */
	const entry = (id, more = {}) => ({
		id,
		key: `alert-${id}`,
		t: old,
		end: null,
		closed: false,
		title: id,
		severity: 'critical',
		sig: null,
		fresh: false,
		bytes: 1,
		file: true,
		...more
	});
	const ids = (/** @type {any[]} */ list) => list.map((one) => one.id);
	const entries = [
		entry('b', { t: old - 1 }),
		entry('a', { t: old - 2 }),
		entry('young', { t: old + 1 }),
		entry('simple', { severity: 'warning' }),
		entry('over', { end: now - 1000 }),
		entry('done', { diag: now - 86_400_000 }),
		entry('gone', { file: false })
	];
	assert.deepEqual(ids(dueDiagnoses(entries, now)), ['a', 'b']);
	assert.deepEqual(ids(dueDiagnoses(entries, now, new Set(['alert-a']))), ['b']);
	// Deux faits aujourd'hui : il en reste un ; celui d'hier ne compte pas.
	const today = [
		...entries,
		entry('x', { diag: now - 3600_000 }),
		entry('y', { diag: now - 60_000 })
	];
	assert.deepEqual(ids(dueDiagnoses(today, now)), ['a']);
	assert.deepEqual(dueDiagnoses([...today, entry('z', { diag: now })], now), []);
});
