import { after, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Un cluster déclaré par ses deux nœuds, `pve-a` d'abord, et deux hôtes séparés aux mêmes numéros d'invité, dans
 * Ressources, Sauvegardes et les lectures de l'assistant. Chaque nœud ne garde que les tâches qu'il a faites.
 */
const HOUR = 3600;
const now = Math.floor(Date.now() / 1000);
const guest = (
	/** @type {number} */ vmid,
	/** @type {string} */ name,
	/** @type {string} */ node
) => ({ vmid, name, node, type: 'lxc', status: 'running' });
const SHARED = {
	guests: [
		guest(100, 'web', 'alpha'),
		guest(201, 'dns', 'beta'),
		guest(202, 'cache', 'beta'),
		guest(203, 'mail', 'beta')
	],
	cluster: [
		{ type: 'cluster', name: 'atelier' },
		{ type: 'node', name: 'alpha', ip: '192.0.2.1' },
		{ type: 'node', name: 'beta', ip: '192.0.2.2' }
	]
};
const solo = (/** @type {string} */ name) => ({
	node: 'pve',
	guests: [guest(100, name, 'pve')],
	cluster: [{ type: 'node', name: 'pve' }],
	saved: {}
});
/** `saved` : l'âge, en heures, de la sauvegarde de chaque invité sur ce nœud. `mail` a migré d'alpha à beta. */
/** @type {Record<string, { node: string, guests: any[], cluster: any[], saved: Record<string, number> }>} */
const HOSTS = {
	'pve-a': { node: 'alpha', ...SHARED, saved: { 100: 5, 203: 24 * 30 } },
	'pve-b': { node: 'beta', ...SHARED, saved: { 201: 6, 203: 7 } },
	'solo-1': solo('jeux'),
	'solo-2': solo('musique')
};
/** @type {Set<string>} */
const down = new Set();
const server = createServer((req, res) => {
	const [, name, path] = /^\/([^/]+)\/api2\/json(.*)$/.exec(req.url ?? '') ?? [];
	const host = HOSTS[name];
	const at = `/nodes/${host.node}`;
	const log = path.match(/\/tasks\/(\d+)(-ko)?\/log/);
	/** @type {any} */
	let data = null;
	if (path === '/cluster/resources?type=vm') data = host.guests;
	else if (path === '/cluster/status') data = host.cluster;
	else if (path === `${at}/storage`) data = [];
	else if (path === `${at}/status`) data = { cpu: 0.1, memory: {}, uptime: 60 };
	else if (log)
		data = [
			{ t: `INFO: Starting Backup of VM ${log[1]} (lxc)` },
			{
				t: log[2]
					? `ERROR: Backup of VM ${log[1]} failed - disque plein`
					: `INFO: Finished Backup of VM ${log[1]} (00:01:00)`
			}
		];
	else if (path.startsWith(`${at}/tasks`))
		data = Object.entries(host.saved).map(([upid, age]) => ({
			upid,
			endtime: now - age * HOUR,
			status: 'OK'
		}));
	else if (/\/rrddata/.test(path)) data = [{ time: now, cpu: 0.5 }];
	// Les courbes viennent du nœud de l'invité : un autre nœud ne les rend pas s'il est en panne.
	const target = path.match(/^\/nodes\/(\w+)\//)?.[1];
	const dead = Object.entries(HOSTS).some(([id, h]) => down.has(id) && h.node === target);
	res.statusCode = data && !dead && !down.has(name) ? 200 : 500;
	res.end(JSON.stringify({ data }));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(undefined)));
const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());

const dir = mkdtempSync(join(tmpdir(), 'preemdesk-cluster-cards-'));
process.env.PREEMDESK_CONFIG = join(dir, 'preemdesk.yaml');
process.env.PREEMDESK_ENV = join(dir, 'absent.env');
process.env.PREEMDESK_HISTORY = join(dir, 'history');
writeFileSync(
	process.env.PREEMDESK_CONFIG,
	[
		'providers:',
		...Object.entries(HOSTS).map(
			([name, { node }]) =>
				`  ${name}: { kind: proxmox, url: 'http://127.0.0.1:${port}/${name}', node: ${node}, token: 'factice!t=0' }`
		),
		'layouts:',
		'  desktop:',
		'    columns: [1fr]',
		'    widgets:',
		"      - { type: traffic, col: 1, sources: [pve-b], options: { machines: ['pve-b/201', 'pve-a/202'] } }",
		"      - { type: traffic, col: 1, options: { machines: ['pve-a/201', 'pve-a/203', 'pve-b/100'] } }",
		'      - { type: guests, col: 1 }',
		'      - { type: backups, col: 1 }'
	].join('\n')
);
mock.timers.enable({ apis: ['Date'], now: Date.now() });
const { fetchWidget } = await import('#lib/providers/index.server.js');
const { runRead } = await import('#lib/assistant/reads.server.js');
const { offeredMachines } = await import('#lib/widgets/traffic/machines.js');
after(() => {
	server.closeAllConnections();
	server.close();
});
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));

/** Tous les caches expirent. @param {string[]} names */
function outage(...names) {
	down.clear();
	for (const name of names) down.add(name);
	mock.timers.tick(HOUR * 1000);
}

test('Ressources : un invité de cluster se choisit une fois, sous le nœud qui le porte', async () => {
	outage();
	const { data } = await fetchWidget('traffic@pve-b');
	assert.deepEqual(
		data.choices.map((/** @type {any} */ c) => `${c.source} ${c.id}`),
		[
			'pve-a pve-a',
			'pve-a pve-a/100',
			'pve-b pve-b',
			'pve-b pve-a/201',
			'pve-b pve-a/202',
			'pve-b pve-a/203',
			'solo-1 solo-1',
			'solo-1 solo-1/100',
			'solo-2 solo-2',
			'solo-2 solo-2/100'
		]
	);
});

test('Ressources : un choix écrit par l’autre nœud reste relevé, coché une fois et décochable', async () => {
	outage();
	const { data } = await fetchWidget('traffic@pve-b');
	assert.ok(data.machines.some((/** @type {any} */ m) => m.id === 'pve-b/201' && m.cpu));
	const offered = (/** @type {string[]} */ chosen) =>
		offeredMachines(data.choices, chosen)
			.filter((item) => /^pve-.\/20[12]$/.test(item.id))
			.map((item) => `${chosen.includes(item.id) ? 'x' : '-'} ${item.id}`);
	assert.deepEqual(offered(['pve-b/201']), ['x pve-b/201', '- pve-a/202']);
	assert.deepEqual(offered(['pve-b/201', 'pve-a/202']), ['x pve-b/201', 'x pve-a/202']);
	assert.deepEqual(offered([]), ['- pve-a/201', '- pve-a/202']);
	// Coché deux fois avant cette version : chacun se décoche encore.
	assert.deepEqual(offered(['pve-b/201', 'pve-a/201']), [
		'x pve-a/201',
		'x pve-b/201',
		'- pve-a/202'
	]);
});

test('Ressources : un nœud en panne, les choix écrits se lisent et rien d’illisible n’est proposé', async () => {
	const read = async (/** @type {string} */ key) => {
		const { data } = await fetchWidget(key);
		return {
			offered: data.choices
				.map((/** @type {any} */ c) => c.id)
				.filter((/** @type {string} */ id) => id.startsWith('pve-')),
			lit: data.machines
				.filter((/** @type {any} */ m) => m.cpu && m.id.includes('/'))
				.map((/** @type {any} */ m) => m.id)
		};
	};
	outage('pve-a');
	const a = await read('traffic@pve-b');
	// `web` vit sur alpha, en panne : aucun nœud ne lit ses courbes.
	assert.deepEqual(a.offered, ['pve-b', 'pve-a/201', 'pve-a/202', 'pve-a/203']);
	assert.deepEqual(a.lit, ['pve-b/201', 'pve-a/202', 'pve-a/201', 'pve-a/203']);
	// L'inverse : un choix écrit par pve-b, d'un invité d'alpha.
	outage('pve-b');
	const b = await read('traffic@pve-a');
	assert.deepEqual(b.offered, ['pve-a', 'pve-a/100']);
	assert.deepEqual(b.lit, ['pve-b/100']);
});

const EVERY = ['backups', 'backups@pve-a', 'backups@pve-b', 'backups@pve-a+pve-b'];
/** Les lignes d'un invité, sur une carte. @param {string} key @param {string} name */
const rows = async (key, name) =>
	(await fetchWidget(key)).data.items.filter((/** @type {any} */ i) => i.name === name);

test('Sauvegardes : jamais sauvegardé, vu par les deux nœuds, une seule ligne', async () => {
	outage();
	for (const key of EVERY)
		assert.deepEqual(
			(await rows(key, 'cache')).map((/** @type {any} */ i) => [i.state, i.reason]),
			[['none', undefined]],
			key
		);
});

test('Sauvegardes : sauvegardé par un seul nœud, ou par les deux, à la date la plus récente', async () => {
	outage();
	for (const key of EVERY)
		for (const [name, hours] of /** @type {const} */ ([
			['web', 5],
			['dns', 6],
			// `mail` a migré : 30 jours sur l'ancien nœud, 7 heures sur le nouveau.
			['mail', 7]
		]))
			assert.deepEqual(
				(await rows(key, name)).map((/** @type {any} */ i) => [i.state, i.ageMs]),
				[['ok', Date.now() - (now - hours * HOUR) * 1000]],
				`${key} ${name}`
			);
});

test('Sauvegardes : jamais sauvegardé nulle part, toujours signalé, même un nœud en panne', async () => {
	for (const [lost, key] of [
		['pve-b', 'backups@pve-a'],
		['pve-a', 'backups@pve-b']
	]) {
		outage(lost);
		// Le nœud en panne a peut-être sa sauvegarde : la ligne reste, et le dit.
		assert.deepEqual(
			(await rows(key, 'cache')).map((/** @type {any} */ i) => [i.state, i.reason]),
			[['none', `sans réponse : ${lost}`]]
		);
	}
	// Une sauvegarde connue le reste.
	assert.equal((await rows('backups@pve-b', 'dns'))[0].state, 'ok');
});

test('Sauvegardes : même numéro sur deux hôtes séparés, deux lignes distinctes', async () => {
	outage();
	const { data } = await fetchWidget('backups@solo-1+solo-2');
	assert.deepEqual(
		data.items.map((/** @type {any} */ i) => [i.source, i.id, i.name, i.state]),
		[
			['solo-1', '100', 'jeux', 'none'],
			['solo-2', '100', 'musique', 'none']
		]
	);
});

test('Sauvegardes : total, échecs, retards et alerte suivent la plus récente', async () => {
	const alert = async () =>
		(await fetchWidget('alerts')).data.alerts.find((/** @type {any} */ a) => a.id === 'backups')
			?.meta;
	const counts = async (/** @type {string} */ key) => {
		const { data } = await fetchWidget(key);
		return [data.total, data.failed, data.late];
	};
	outage();
	for (const key of EVERY) assert.deepEqual(await counts(key), [3, 0, 0], key);
	assert.equal(await alert(), undefined);
	// Le second nœud rate `dns` une heure plus tard : la carte et l'alerte du premier le disent.
	HOSTS['pve-b'].saved['201-ko'] = 1;
	outage();
	for (const key of EVERY) assert.deepEqual(await counts(key), [3, 1, 0], key);
	assert.equal(await alert(), 'dns');
	delete HOSTS['pve-b'].saved['201-ko'];
});

/** Ce que rend une lecture de l'assistant : par source, son état et ses invités. @param {string} name @param {string} field */
const read = async (name, field) =>
	(await runRead(name, {}, 'all')).map(
		(/** @type {any} */ card) =>
			`${card.source} ${card.status === 'down' ? 'down' : 'lu'} ${(card.data?.[field] ?? []).map((/** @type {any} */ g) => g.name).sort()}`
	);

test('assistant : les invités d’un cluster se lisent une fois, une source en panne reste dite', async () => {
	outage();
	const apart = ['solo-1 lu jeux', 'solo-2 lu musique'];
	assert.deepEqual(await read('guests', 'guests'), [
		'pve-a lu web',
		'pve-b lu cache,dns,mail',
		...apart
	]);
	// Une carte ne passe hors ligne qu'au troisième échec de suite.
	for (let i = 0; i < 2; i += 1) {
		outage('pve-a');
		await read('guests', 'guests');
	}
	outage('pve-a');
	assert.deepEqual(await read('guests', 'guests'), [
		'pve-a down ',
		'pve-b lu cache,dns,mail,web',
		...apart
	]);
	// Le niveau ne change pas ce qui est masqué.
	assert.ok(!JSON.stringify(await runRead('guests', {}, 'facts')).includes('192.0.2.'));
});

test('assistant : les sauvegardes d’un cluster se lisent une fois, comptes compris', async () => {
	outage();
	assert.deepEqual(await read('backups', 'items'), [
		'pve-a lu web',
		'pve-b lu cache,dns,mail',
		'solo-1 lu jeux',
		'solo-2 lu musique'
	]);
	const [a, b] = await runRead('backups', {}, 'all');
	assert.deepEqual([a.data.total, b.data.total], [1, 2]);
});
