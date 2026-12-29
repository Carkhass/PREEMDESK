import assert from 'node:assert/strict';
import { test } from 'node:test';
import { containerRows, containerUsage } from '#lib/providers/portainer.js';
import { setLocale } from '#lib/i18n/t.js';
import { groupByManager } from '#lib/providers/managers.js';

const MIB = 1024 ** 2;
/** Une réponse `stats?one-shot=true` de Docker : pas de `precpu_stats`. */
const stats = (/** @type {number} */ total, /** @type {number} */ system) => ({
	cpu_stats: { cpu_usage: { total_usage: total }, system_cpu_usage: system, online_cpus: 4 },
	precpu_stats: { cpu_usage: {} },
	memory_stats: { usage: 300 * MIB, limit: 8192 * MIB, stats: { inactive_file: 100 * MIB } }
});

test('Conteneurs : le CPU se mesure entre deux relevés, comme docker stats', () => {
	const first = containerUsage(stats(1000, 10000));
	assert.equal(first.cpu, null);
	assert.equal(first.mem, 200 * MIB);
	assert.equal(first.limit, 8192 * MIB);
	// 500 de processeur sur 2 000 de système, 4 cœurs : un cœur entier, 100 %.
	const second = containerUsage(stats(1500, 12000), first.sample ?? undefined);
	assert.equal(second.cpu, 100);
});

test('Conteneurs : une réponse vide ne donne rien, sans casser', () => {
	assert.deepEqual(containerUsage(null), { cpu: null, mem: null, limit: null, sample: null });
});

test('Conteneurs : en défaut d’abord, puis les plus gourmands, puis les arrêtés', () => {
	const docker = {
		total: 4,
		running: 2,
		list: [
			{ name: 'caddy', state: 'running', status: '6 j' },
			{ name: 'minecraft', state: 'stopped', status: 'arrêté' },
			{ name: 'plex', state: 'running', status: '2 j' },
			{ name: 'tdarr', state: 'failing', reason: 'redémarre en boucle', status: 'redémarre' }
		]
	};
	const card = containerRows(docker, {
		caddy: { cpu: 0.5, mem: 40 * MIB, limit: null },
		plex: { cpu: 140, mem: 2000 * MIB, limit: null }
	});
	assert.deepEqual(
		card.rows.map((row) => row.name),
		['tdarr', 'plex', 'caddy', 'minecraft']
	);
	assert.equal(card.failing, 1);
	assert.equal(card.rows[3].cpu, null);
});

test('Services : le groupe « Autres » suit la langue', () => {
	const other = () =>
		groupByManager({
			services: [
				{ name: 'Routeur', state: 'up', meta: '', group: 'infra', href: 'http://192.0.2.1' }
			],
			containers: [{ name: 'redis', state: 'running', status: '6 j' }]
		}).managers.at(-1);
	assert.equal(other()?.name, 'Autres');
	setLocale('en-GB');
	try {
		assert.deepEqual([other()?.id, other()?.name], ['other', 'Other']);
	} finally {
		setLocale('fr-FR');
	}
});

test('Services : la consommation des conteneurs se rattache aux tuiles et puces', () => {
	const grouped = groupByManager({
		services: [
			{
				name: 'Plex',
				state: 'up',
				meta: '0 stream',
				group: 'medias',
				href: 'https://plex.example.com'
			}
		],
		containers: [
			{ name: 'plex', state: 'running', status: '6 j' },
			{ name: 'redis', state: 'running', status: '6 j' }
		],
		usage: {
			plex: { cpu: 42.5, mem: 1024 * MIB, limit: 8192 * MIB },
			redis: { cpu: 0.4, mem: 32 * MIB, limit: 8192 * MIB }
		}
	});
	assert.deepEqual(grouped.services[0].usage, {
		cpu: 42.5,
		mem: 1024 * MIB,
		limit: 8192 * MIB
	});
	assert.deepEqual(grouped.managers[0].dots[0].usage, {
		cpu: 0.4,
		mem: 32 * MIB,
		limit: 8192 * MIB
	});
});
