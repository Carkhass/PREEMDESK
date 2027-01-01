import { after, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { glancesFill } from '#lib/providers/glances.js';

/**
 * Un même disque lu par Proxmox et par Glances : Proxmox compte libre la réserve de Linux (89 %), Glances non (94 %).
 * Deux machines, `alpha` (127.0.0.1) et `beta` (localhost), montent chacune leur disque sur « / ».
 */
const GB = 1e9;
const SIZE = 1000 * GB;
const root = (/** @type {number} */ used, /** @type {number} */ percent) => ({
	device_name: '/dev/sda1',
	fs_type: 'ext4',
	mnt_point: '/',
	size: SIZE,
	used,
	percent
});
/** @type {Record<string, any>} */
const GLANCES = { 'g-alpha': root(890 * GB, 93.7), 'g-beta': root(500 * GB, 52.6) };
const DECLARED = [
	{ storage: 'local', type: 'dir', path: '/var/lib/vz' },
	{ storage: 'archive', type: 'dir', path: '/mnt/archive' },
	{ storage: 'thin', type: 'lvmthin' }
];
const volume = (/** @type {string} */ storage, /** @type {number} */ used, total = SIZE) => ({
	storage,
	active: 1,
	total,
	used
});
/** @type {Record<string, { ip: string, volumes: any[] }>} */
const NODES = {
	alpha: {
		ip: '127.0.0.1',
		// `archive` a son propre disque, de la même taille, que Glances ne montre pas.
		volumes: [volume('local', 890 * GB), volume('archive', 700 * GB), volume('thin', 890 * GB)]
	},
	beta: { ip: 'localhost', volumes: [volume('local', 500 * GB)] }
};
let mute = false;
const server = createServer((req, res) => {
	const [, name, path] = /^\/([^/]+)(?:\/api2\/json|\/api\/4)(.*)$/.exec(req.url ?? '') ?? [];
	/** @type {any} */
	let data = null;
	if (GLANCES[name]) {
		if (!mute && path === '/fs') data = [GLANCES[name]];
		else if (!mute && path === '/pluginslist') data = ['fs'];
	} else if (path === '/storage') data = DECLARED;
	else if (path === '/cluster/status') data = [{ type: 'node', name, ip: NODES[name].ip }];
	else if (path === '/cluster/resources?type=vm') data = [];
	else if (path === `/nodes/${name}/storage`) data = NODES[name].volumes;
	else if (path === `/nodes/${name}/status`) data = { cpu: 0.1, memory: {}, uptime: 60 };
	else if (path?.includes('/rrddata')) data = [];
	res.statusCode = data ? 200 : 500;
	res.end(JSON.stringify(GLANCES[name] ? data : { data }));
});
await new Promise((resolve) => server.listen(0, () => resolve(undefined)));
const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());

const dir = mkdtempSync(join(tmpdir(), 'preemdesk-disk-'));
process.env.PREEMDESK_CONFIG = join(dir, 'preemdesk.yaml');
process.env.PREEMDESK_ENV = join(dir, 'absent.env');
process.env.PREEMDESK_HISTORY = join(dir, 'history');
writeFileSync(
	process.env.PREEMDESK_CONFIG,
	[
		'providers:',
		...Object.entries(NODES).map(
			([node]) =>
				`  ${node}: { kind: proxmox, url: 'http://127.0.0.1:${port}/${node}', node: ${node}, token: 'factice!t=0' }`
		),
		...Object.keys(GLANCES).map(
			(name) =>
				`  ${name}: { kind: glances, url: 'http://${NODES[name.slice(2)].ip}:${port}/${name}' }`
		),
		'topology:',
		'  nodes:',
		'    - { id: a, kind: nas, name: A, volume: local }',
		'    - { id: b, kind: nas, name: B, volume: beta/local }',
		'layouts: { desktop: { columns: [1fr], widgets: [{ type: alerts, col: 1 }, { type: topology, col: 1 }] } }'
	].join('\n')
);
const { fetchWidget } = await import('#lib/providers/index.server.js');
after(() => {
	server.closeAllConnections();
	server.close();
});
// À la sortie : sous Windows, supprimer le dossier que la config surveille retient le processus.
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));

/** Les pourcentages que montrent les vues : les volumes du Plan 2D, puis les nœuds. */
async function shown() {
	const { data } = await fetchWidget('topology');
	return {
		...Object.fromEntries(
			data.volumes.map((/** @type {any} */ v) => [v.name, Math.round(Number(v.pct))])
		),
		...Object.fromEntries(
			data.nodes
				.filter((/** @type {any} */ n) => n.kind === 'nas')
				.map((/** @type {any} */ n) => [n.name, n.full])
		)
	};
}

test('topologie : le chiffre de Glances, celui de l’alerte ; chaque machine garde son « / »', async () => {
	assert.deepEqual(await shown(), { archive: 70, local: 94, thin: 89, A: 94, B: 53 });
	const { data } = await fetchWidget('alerts');
	const alert = data.alerts.find((/** @type {any} */ a) => a.id === 'disk:g-alpha /');
	assert.match(alert.title, /\b94\b/);
});

test('topologie : Glances muet, le calcul de Proxmox revient', async () => {
	mute = true;
	mock.timers.enable({ apis: ['Date'], now: Date.now() + 10 * 60_000 });
	try {
		assert.deepEqual(await shown(), { archive: 70, local: 89, thin: 89, A: 89, B: 50 });
	} finally {
		mock.timers.reset();
	}
});

test('glancesFill : un partage NFS se lit chez son serveur ; un doute laisse le volume de côté', () => {
	const mount = {
		name: 'nas',
		used: 890 * GB,
		size: SIZE,
		spots: [
			{ host: '192.0.2.1', path: '/mnt/pve/nas' },
			{ host: '192.0.2.2', path: '/srv/data' }
		]
	};
	const disk = (/** @type {string} */ name, pct = 93.7, size = SIZE, used = 890 * GB) => ({
		name,
		pct,
		size,
		used
	});
	const fill = (/** @type {any[]} */ ...machines) =>
		glancesFill(
			[mount],
			machines.map(([host, ...volumes]) => ({ host, volumes }))
		);
	assert.deepEqual(fill(['192.0.2.2', disk('/'), disk('/srv/data')]), { nas: 93.7 });
	assert.deepEqual(fill(['192.0.2.2', disk('/srv', 93.7, SIZE + 1000)]), { nas: 93.7 });
	// Une autre machine, une autre taille, un nom qui commence pareil, un disque moins plein au-dessus.
	assert.deepEqual(fill(['192.0.2.3', disk('/srv/data')]), {});
	assert.deepEqual(fill(['192.0.2.2', disk('/srv/data', 93.7, SIZE * 2)]), {});
	assert.deepEqual(fill(['192.0.2.2', disk('/srv/da')]), {});
	assert.deepEqual(fill(['192.0.2.2', disk('/', 52.6, SIZE, 500 * GB)]), {});
	// Deux lectures qui se contredisent.
	assert.deepEqual(
		fill(['192.0.2.2', disk('/srv/data')], ['192.0.2.2', disk('/srv/data', 60)]),
		{}
	);
	assert.deepEqual(fill(), {});
});
