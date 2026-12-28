import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

/**
 * Les pannes d'un cluster déclaré par deux de ses nœuds, `pve-a` d'abord, à côté d'un hôte seul. Chaque scénario
 * tourne dans son propre processus, comme un démarrage de Preemdesk : seule son horloge avance.
 */
const guest = (
	/** @type {number} */ vmid,
	/** @type {string} */ name,
	/** @type {string} */ node
) => ({
	vmid,
	name,
	node,
	type: 'lxc',
	status: name === 'cache' ? 'stopped' : 'running'
});
const SHARED = {
	guests: [guest(100, 'web', 'alpha'), guest(201, 'dns', 'beta'), guest(202, 'cache', 'beta')],
	cluster: [
		{ type: 'cluster', name: 'atelier' },
		{ type: 'node', name: 'alpha', ip: '192.0.2.1' },
		{ type: 'node', name: 'beta', ip: '192.0.2.2' }
	]
};
/** @type {Record<string, { node: string, guests: any[], cluster: any[] }>} */
const HOSTS = {
	'pve-a': { node: 'alpha', ...SHARED },
	'pve-b': { node: 'beta', ...SHARED },
	solo: {
		node: 'pve',
		guests: [guest(100, 'jeux', 'pve')],
		cluster: [{ type: 'node', name: 'pve' }]
	}
};
/** Ce qui ne répond plus : `pve-a`, ou `pve-b/cluster/status` ; et le code rendu. @type {Record<string, number>} */
const down = {};
/** @type {string[]} */
const asked = [];
const server = createServer((req, res) => {
	const [, name, path] = /^\/([^/]+)\/api2\/json(.*)$/.exec(req.url ?? '') ?? [];
	if (name === 'set') {
		for (const key of Object.keys(down)) delete down[key];
		Object.assign(down, JSON.parse(decodeURIComponent(path.slice(2))));
		return res.end('{}');
	}
	asked.push(`${name}${path}`);
	const host = HOSTS[name];
	/** @type {any} */
	let data = null;
	if (path === '/cluster/resources?type=vm') data = host.guests;
	else if (path === '/cluster/status') data = host.cluster;
	else if (path === '/storage') data = [];
	else if (path === `/nodes/${host.node}/storage`)
		data = [{ storage: 'backup', active: 1, total: 100, used: 20 }];
	else if (path === `/nodes/${host.node}/status`) data = { cpu: 0.1, memory: {}, uptime: 60 };
	else if (path.startsWith(`/nodes/${host.node}/rrddata`)) data = [];
	const failure = down[name] ?? down[`${name}${path}`];
	res.statusCode = failure ?? (data ? 200 : 500);
	res.end(JSON.stringify({ data }));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(undefined)));
const base = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (server.address()).port}`;
const dir = mkdtempSync(join(tmpdir(), 'preemdesk-outage-'));
after(() => {
	server.closeAllConnections();
	server.close();
	rmSync(dir, { recursive: true, force: true });
});

const config = (/** @type {string[]} */ names, extra = '') =>
	[
		'providers:',
		...names.map(
			(name) =>
				`  ${name}: { kind: proxmox, url: '${base}/${name}', node: ${HOSTS[name].node}, token: 'factice!t=0' }`
		),
		'layouts: { desktop: { columns: [1fr], widgets: [{ type: guests, col: 1 }, { type: topology, col: 1 }] } }',
		extra
	].join('\n');
const ALL = ['pve-a', 'pve-b', 'solo'];

/** Ce que chaque scénario a sous la main ; `later` laisse expirer tous les caches. */
const PRELUDE = `
import { mock } from 'node:test';
mock.timers.enable({ apis: ['Date'], now: Date.now() });
const providers = await import('#lib/providers/index.server.js');
const uptime = await import('#lib/history/uptime.server.js');
const { saveHistory } = await import('#lib/history/recorder.server.js');
const set = (down) => fetch('${base}/set/api2/json/?' + encodeURIComponent(JSON.stringify(down)));
const later = () => mock.timers.tick(3600000);
const items = async () => {
	await uptime.syncAlertTick();
	return (await uptime.readUptime(24)).items.map((i) => i.id + ' ' + i.state);
};
const guests = async () => (await providers.fetchWidget('guests@pve-a+pve-b')).data.guests.map((g) => g.host + '/' + g.name);
const nodes = async () => (await providers.fetchWidget('topology')).data.nodes.filter((n) => n.guest);
const out = {};
`;
/**
 * @param {string} history Le dossier d'historique : le même d'un scénario à l'autre est un redémarrage.
 * @param {string} body
 * @param {string} [yaml]
 */
async function run(history, body, yaml = config(ALL)) {
	const folder = join(dir, history);
	mkdirSync(folder, { recursive: true });
	writeFileSync(join(folder, 'preemdesk.yaml'), yaml);
	const { stdout } = await promisify(execFile)(
		process.execPath,
		[
			'--input-type=module',
			'-e',
			`${PRELUDE}${body}\nprocess.stdout.write('\\n@@' + JSON.stringify(out), () => process.exit(0));`
		],
		{
			env: {
				...process.env,
				NODE_TEST_CONTEXT: '',
				PREEMDESK_CONFIG: join(folder, 'preemdesk.yaml'),
				PREEMDESK_ENV: join(folder, 'absent.env'),
				PREEMDESK_HISTORY: join(folder, 'history')
			}
		}
	);
	return JSON.parse(stdout.slice(stdout.lastIndexOf('@@') + 2));
}

const STABLE = [
	'guest-pvea-100 up',
	'guest-pvea-201 up',
	'guest-pvea-202 down',
	'guest-solo-100 up'
];

test('disponibilité : la panne du premier nœud ou une lecture ratée ne change aucun identifiant', async () => {
	const out = await run(
		'panne',
		`await set({}); out.both = await items();
		await set({ 'pve-a': 500 }); later(); out.down = await items();
		await set({ 'pve-b/cluster/status': 500 }); later(); out.unread = await items();
		await set({}); later(); out.back = await items(); saveHistory();`
	);
	assert.deepEqual(out, { both: STABLE, down: STABLE, unread: STABLE, back: STABLE });
	// Un redémarrage pendant la panne : le cluster se retrouve sur le disque.
	const again = await run('panne', `await set({ 'pve-a': 500 }); out.items = await items();`);
	assert.deepEqual(again.items, STABLE);
	// Aucun fichier au nom du second nœud.
	assert.ok(existsSync(join(dir, 'panne/history/uptime-guest-pvea-201.json')));
	assert.ok(!existsSync(join(dir, 'panne/history/uptime-guest-pveb-201.json')));
});

test('disponibilité : premier démarrage en pleine panne, rien n’est relevé sous un nom douteux', async () => {
	const out = await run(
		'froid',
		`await set({ 'pve-a': 500 }); out.cold = await items();
		out.choices = (await providers.fetchWidget('traffic@pve-b')).data.choices.map((c) => c.id);
		await set({}); later(); out.back = await items();`
	);
	assert.deepEqual(out.cold, ['guest-solo-100 up']);
	// Ressources ne propose que ce qui se lit : sous le nom du nœud qui répond, sans les invités de l'autre.
	assert.deepEqual(out.choices, ['pve-b', 'pve-b/201', 'pve-b/202', 'solo', 'solo/100']);
	assert.deepEqual([...out.back].sort(), STABLE);
	const unread = await run(
		'rate',
		`await set({ 'pve-b/cluster/status': 500 }); out.items = await items();`
	);
	assert.deepEqual(unread.items, STABLE);
});

test('disponibilité : un nœud reconnu en cours de route ne laisse pas d’invité figé', async () => {
	const out = await run(
		'droits',
		`await set({ 'pve-b/cluster/status': 403 }); out.refused = await items();
		await set({}); later(); out.granted = await items();
		await set({ 'pve-b/cluster/status': 403 }); later(); out.again = await items();`
	);
	// Sans droit de lire le cluster, les deux sources restent séparées, comme avant.
	assert.ok(out.refused.includes('guest-pveb-201 up'));
	assert.deepEqual([...out.granted].sort(), STABLE);
	assert.deepEqual([...out.again].sort(), STABLE);
});

test('Topologie et Invités : premier nœud en panne, chacun garde son numéro et son hôte', async () => {
	const yaml = config(
		ALL,
		`topology:
  nodes:
    - { id: dns, kind: dns, name: DNS, guest: '201' }
    - { id: web, kind: guest, name: WEB, guest: 'pve-b/100' }`
	);
	const out = await run(
		'graphe',
		`const read = async () => ({
			guests: await guests(),
			nodes: (await nodes()).map((n) => [n.id, n.guest, n.state, n.on ?? null].join(' ')),
			proposed: (await providers.proposeTopology()).nodes.map((n) => n.id).filter((id) => /\\d/.test(id))
		});
		await set({}); out.both = await read();
		await set({ 'pve-a': 500 }); later(); out.a = await read();
		await set({ 'pve-b': 500 }); later(); out.b = await read();`,
		yaml
	);
	assert.deepEqual(out.both, {
		guests: ['pve-a/web', 'pve-b/dns', 'pve-b/cache'],
		nodes: [
			'dns 201 up pve-b/host',
			'web 100 up ',
			'202 202 down pve-b/host',
			'solo/100 solo/100 up '
		],
		proposed: []
	});
	assert.deepEqual(out.a, out.both);
	assert.deepEqual(out.b, out.both);
});

test('graphe : les autres hôtes ne lisent ni les disques ni SMART', async () => {
	asked.length = 0;
	await run('disques', `await set({}); await nodes();`);
	assert.ok(asked.includes('pve-a/nodes/alpha/disks/list'));
	assert.ok(!asked.includes('pve-b/nodes/beta/disks/list'));
	// Le nœud lit déjà ses stockages : ses volumes n'ajoutent aucun appel.
	assert.equal(asked.filter((path) => path === 'pve-b/nodes/beta/storage').length, 1);
});

test('un seul Proxmox, même dans un cluster : relevé sous son nom, statut lisible ou non', async () => {
	const out = await run(
		'seul',
		`await set({ 'pve-b/cluster/status': 500 }); out.unread = await items();
		await set({}); later(); out.read = await items();`,
		config(['pve-b'])
	);
	const own = ['guest-pveb-100 up', 'guest-pveb-201 up', 'guest-pveb-202 down'];
	assert.deepEqual(out, { unread: own, read: own });
});

test('clusters homonymes ou recomposés : seule une adresse commune les rapproche', async () => {
	const { findCluster } = await import('#lib/providers/cluster.js');
	const declared = ['a', 'b', 'c'].map((source) => ({ source, node: `n${source}` }));
	/** @type {Record<string, any>} */
	const known = {
		a: { name: 'pve', nodes: ['na@192.0.2.1', 'nb@'] },
		// Vu de `b`, un nœud s'est ajouté ; vu de `a`, `b` est éteint et sans adresse.
		b: { name: 'pve', nodes: ['na@192.0.2.1', 'nb@192.0.2.2', 'nd@192.0.2.4'] },
		c: { name: 'pve', nodes: ['na@198.51.100.1', 'nc@198.51.100.3'] }
	};
	const first = (/** @type {string} */ source) =>
		findCluster(source, declared, (item) => known[item.source])?.first;
	assert.deepEqual([first('a'), first('b'), first('c')], ['a', 'a', 'c']);
});
