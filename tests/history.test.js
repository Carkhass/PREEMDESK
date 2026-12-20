import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARCHIVE_VERSION, TIERS, createArchive, recordedTraffic } from '#lib/history/archive.js';
import { curvePath, gapLines } from '#lib/format.js';
import { rangeOf } from '#lib/widgets/traffic/time.js';
import { UNRAID_SAMPLE_QUERY, createUnraid } from '#lib/providers/unraid.js';
import { CARD_SOURCES } from '#lib/config/instances.js';
import { createLoadMemory } from '#lib/history/loads.server.js';

const DAY = 86400;
/** Une heure ronde, pour que les tranches tombent juste. */
const T0 = 1_800_000_000 - (1_800_000_000 % DAY);

test('historique : chaque relevé compte dans les trois niveaux, en moyenne par tranche', () => {
	const archive = createArchive(['cpu', 'ram']);
	archive.add(T0, { cpu: 10, ram: 40 });
	archive.add(T0 + 30, { cpu: 20, ram: null });
	archive.add(T0 + 60, { cpu: 50, ram: 60 });
	const saved = archive.toJSON();
	assert.equal(saved.version, ARCHIVE_VERSION);
	// La première minute est close : la moyenne de ses deux relevés, la RAM sur le seul qu'elle a eu.
	assert.deepEqual(saved.tiers[0].points, [[T0, 15, 40]]);
	assert.deepEqual(saved.tiers[0].open, { t: T0 + 60, sums: [50, 60], counts: [1, 1] });
	// La demi-heure et les 6 h sont encore ouvertes, avec les trois relevés.
	assert.deepEqual(saved.tiers[1].open?.counts, [3, 2]);
	assert.deepEqual(saved.tiers[2].open?.sums, [80, 100]);
	assert.ok(archive.dirty);
	archive.saved();
	assert.ok(!archive.dirty);
});

test('historique : le débit descendant garde son arrondi au dixième', () => {
	const archive = createArchive(['down', 'up', 'ping']);
	archive.add(T0, { down: 12.34, up: 5.67, ping: null });
	archive.add(T0 + 60, { down: 20 });
	assert.deepEqual(archive.toJSON().tiers[0].points, [[T0, 12.3, 5.7, null]]);
});

test('historique : un relevé vide ou en arrière ne change rien', () => {
	const archive = createArchive(['cpu', 'ram']);
	archive.add(T0 + 120, { cpu: 30, ram: 30 });
	archive.saved();
	archive.add(T0 + 180, { cpu: null, ram: Number.NaN });
	archive.add(T0, { cpu: 99, ram: 99 });
	assert.ok(!archive.dirty);
	assert.deepEqual(archive.toJSON().tiers[0].open?.sums, [30, 30]);
});

test('historique : chaque niveau oublie ce qui dépasse sa longueur', () => {
	const archive = createArchive(['cpu', 'ram']);
	const { step, keep } = TIERS[0];
	for (let i = 0; i <= keep + 5; i++) archive.add(T0 + i * step, { cpu: i % 100, ram: 1 });
	const minutes = archive.toJSON().tiers[0].points;
	assert.ok(minutes.length <= keep);
	assert.ok(/** @type {number} */ (minutes[0][0]) > T0 + 5 * step - 1);
	// La demi-heure, elle, se souvient encore du premier relevé.
	assert.equal(archive.toJSON().tiers[1].points[0][0], T0);
	assert.equal(archive.since(), T0);
});

test('historique : « relevé depuis » donne l’heure du premier relevé, pas le début de sa tranche', () => {
	const archive = createArchive(['cpu', 'ram']);
	archive.add(T0 + 7300, { cpu: 1, ram: 1 });
	archive.add(T0 + 7400, { cpu: 1, ram: 1 });
	assert.equal(archive.since(), T0 + 7300);
	assert.equal(createArchive(['cpu', 'ram'], archive.toJSON()).since(), T0 + 7300);
});

test('historique : une durée se lit au niveau qui la couvre, ramenée à 96 points au plus', () => {
	const archive = createArchive(['cpu', 'ram']);
	for (let i = 0; i < 90; i++) archive.add(T0 + i * 60, { cpu: 20, ram: 50 });
	const now = T0 + 89 * 60 + 10;
	const hour = archive.series(1, now);
	assert.equal(hour.cpu.length, 60);
	assert.equal(hour.times.at(-1), T0 + 89 * 60);
	assert.ok(hour.cpu.every((value) => value === 20));
	// Sur 24 h, l'heure et demie relevée occupe la fin ; le début reste vide, jamais à zéro.
	const day = archive.series(24, now);
	assert.equal(day.cpu.length, 96);
	assert.equal(day.cpu[0], null);
	assert.equal(day.cpu.at(-1), 20);
	// La semaine passe aux demi-heures, l'année aux tranches de 6 h.
	assert.equal(archive.series(168, now).ram.at(-1), 50);
	assert.equal(archive.series(8760, now).ram.at(-1), 50);
});

test('historique : un fichier relu reprend où il en était, un fichier étranger repart de zéro', () => {
	const archive = createArchive(['cpu', 'ram']);
	archive.add(T0, { cpu: 12, ram: 34 });
	archive.add(T0 + 60, { cpu: 56, ram: 78 });
	archive.describe({ name: 'TOWER', note: 'Unraid 7.2' });
	const copy = createArchive(['cpu', 'ram'], JSON.parse(JSON.stringify(archive.toJSON())));
	assert.deepEqual(copy.toJSON(), archive.toJSON());
	assert.equal(copy.meta.name, 'TOWER');
	assert.ok(!copy.dirty);

	for (const bad of [
		null,
		'texte',
		{ version: 99 },
		{ ...archive.toJSON(), names: ['cpu'] },
		{ ...archive.toJSON(), tiers: [] }
	]) {
		const fresh = createArchive(['cpu', 'ram'], bad);
		assert.equal(fresh.since(), null);
	}
	// Une ligne abîmée est écartée, les autres restent.
	const damaged = JSON.parse(JSON.stringify(archive.toJSON()));
	damaged.tiers[0].points.push(['x', 1, 2], [T0 + 600, 'NaN', 1]);
	assert.equal(createArchive(['cpu', 'ram'], damaged).toJSON().tiers[0].points.length, 1);
});

test('historique : la carte dit depuis quand une machine est relevée, tant que c’est court', () => {
	const archive = createArchive(['cpu', 'ram']);
	const range = rangeOf('24h');
	const empty = recordedTraffic(archive, range, { name: 'unraid', kind: 'Unraid' }, T0);
	assert.equal(empty.name, 'UNRAID');
	assert.equal(empty.io, null);
	assert.equal(empty.note, 'aucun relevé encore');
	assert.ok(empty.cpu.every((value) => value === null));

	archive.add(T0, { cpu: 5, ram: 6 });
	archive.describe({ name: 'TOWER', note: '4c/4t · 4 Go' });
	const young = recordedTraffic(archive, range, { name: 'unraid', kind: 'Unraid' }, T0 + 600);
	assert.equal(young.name, 'TOWER');
	assert.match(young.note, /^4c\/4t · 4 Go · relevé depuis /);
	// Sur une heure déjà remplie, plus besoin de le dire.
	for (let i = 1; i <= 70; i++) archive.add(T0 + i * 60, { cpu: 5, ram: 6 });
	const full = recordedTraffic(
		archive,
		rangeOf('1h'),
		{ name: 'unraid', kind: 'Unraid' },
		T0 + 4200
	);
	assert.equal(full.note, '4c/4t · 4 Go');
});

test('tracé : une valeur absente coupe la courbe au lieu de tomber à zéro', () => {
	assert.deepEqual(gapLines([10, 20], 10), {
		line: 'M0.0 90.0L10.0 80.0',
		area: 'M0.0 100L0.0 90.0L10.0 80.0L10.0 100Z'
	});
	// Deux morceaux, et rien à zéro entre eux.
	const { line } = gapLines([10, 20, null, 30, 40], 40);
	assert.equal(line, 'M0.0 90.0L10.0 80.0M30.0 70.0L40.0 60.0');
	// Un relevé seul se voit : un court trait à sa hauteur.
	assert.equal(gapLines([null, null, 50], 20).line, 'M15.0 50.0L20.0 50.0');
	assert.equal(gapLines([null, null], 20).line, '');
	assert.equal(gapLines([5], 20).line, '');
	// La comète relie les relevés, sans passer par zéro.
	assert.equal(curvePath([null, 50, 20], 10, 10), 'M5.0 5.0L10.0 8.0');
});

test('Unraid : le relevé de fond ne lit que le CPU, ses cœurs et la RAM', async () => {
	/** @type {any[]} */
	const calls = [];
	/** @param {string} url @param {any} options */
	const json = async (url, options) => {
		calls.push({ url, body: JSON.parse(options.body) });
		return {
			data: {
				metrics: {
					cpu: { percentTotal: 4.5, cpus: [{ percentTotal: 3 }, { percentTotal: 6 }] },
					memory: { percentTotal: '38.7' }
				}
			}
		};
	};
	const unraid = createUnraid({ url: 'http://nas', key: 'k' }, /** @type {any} */ (json));
	assert.deepEqual(await unraid.sample(), { cpu: 4.5, ram: 38.7, cores: [3, 6] });
	assert.equal(calls[0].url, 'http://nas/graphql');
	assert.equal(calls[0].body.query, UNRAID_SAMPLE_QUERY);
	assert.ok(!UNRAID_SAMPLE_QUERY.includes('array'));

	const refused = createUnraid(
		{ url: 'http://nas', key: 'k' },
		/** @type {any} */ (async () => ({ errors: [{ message: 'non' }] }))
	);
	await assert.rejects(refused.sample());
	// Une carte Ressources peut lire une source Unraid.
	assert.ok(CARD_SOURCES.traffic.kinds.includes('unraid'));
});

test('crêtes : les derniers relevés de charge de chaque machine', () => {
	const memory = createLoadMemory();
	const t = 1_800_000_000_000;
	memory.add('pve', t, [10.4, 80]);
	// Le relevé de fond ne double pas une carte qui vient de lire la machine…
	memory.add('pve', t + 5000, [20, 70], { fill: true });
	assert.deepEqual(memory.add('pve', t + 10000, [30, 60]), [
		{ at: t, loads: [10, 80] },
		{ at: t + 10000, loads: [30, 60] }
	]);
	// …mais remplit quand aucune page n'est ouverte.
	assert.equal(memory.add('pve', t + 40000, [40, 50], { fill: true }).length, 3);
	// Deux cartes à la fois : une seule lecture garde sa place.
	assert.equal(memory.add('pve', t + 40500, [41, 51]).at(-1)?.loads[0], 41);
	assert.equal(memory.add('pve', t + 40600, [null, 51]).length, 3);
	// Un autre nombre de cœurs repart de zéro ; un relevé trop vieux ne se rend plus.
	assert.deepEqual(memory.add('pve', t + 50000, [12]), [{ at: t + 50000, loads: [12] }]);
	assert.deepEqual(memory.add('nas', t, [5]), [{ at: t, loads: [5] }]);
	assert.deepEqual(memory.add('nas', t + 31 * 60000, [6]), [{ at: t + 31 * 60000, loads: [6] }]);
	for (let i = 1; i <= 40; i++) memory.add('nas', t + 31 * 60000 + i * 5000, [i]);
	assert.equal(memory.add('nas', t + 40 * 60000, [7]).length, 36);

	// Relue du disque : ce qui n'a pas la bonne forme est ignoré.
	assert.ok(memory.dirty);
	const again = createLoadMemory({
		...JSON.parse(JSON.stringify(memory)),
		bad: [
			{ at: 'x', loads: [1] },
			{ at: t, loads: [] }
		]
	});
	assert.equal(again.add('pve', t + 50001, [13]).length, 1);
	assert.equal(again.add('bad', t, [1]).length, 1);
	assert.equal(createLoadMemory('nimporte').add('x', t, [1]).length, 1);
});
