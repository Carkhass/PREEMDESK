import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * De faux Proxmox, un par chemin : `pve-a` et `pve-b` sont deux nœuds du même cluster (un troisième n'est pas
 * déclaré) et rendent tous les mêmes invités ; `solo-1` et `solo-2` sont deux hôtes séparés, au même nom de nœud
 * et aux mêmes numéros d'invité. `pve-a` et `solo-1` montent chacun leur NAS, sous le même nom de volume.
 */
/** @param {number} vmid @param {string} name @param {string} node */
const guest = (vmid, name, node) => ({ vmid, name, node, type: 'lxc', status: 'running' });
const CLUSTER_GUESTS = [
	guest(100, 'web', 'alpha'),
	guest(201, 'dns', 'beta'),
	guest(301, 'cache', 'gamma')
];
const CLUSTER = [
	{ type: 'cluster', name: 'atelier', nodes: 3, quorate: 1 },
	{ type: 'node', name: 'alpha', ip: '192.0.2.1', online: 1 },
	{ type: 'node', name: 'beta', ip: '192.0.2.2', online: 1 },
	{ type: 'node', name: 'gamma', ip: '192.0.2.3', online: 1 }
];
/** @type {Record<string, { node: string, guests: any[], cluster: any[], ips: Record<string, string>, share?: { server: string, used: number } }>} */
const HOSTS = {
	'pve-a': {
		node: 'alpha',
		guests: CLUSTER_GUESTS,
		cluster: CLUSTER,
		ips: { 100: '192.0.2.100' },
		share: { server: '192.0.2.10', used: 80 }
	},
	'pve-b': { node: 'beta', guests: CLUSTER_GUESTS, cluster: CLUSTER, ips: { 201: '192.0.2.201' } },
	'solo-1': {
		node: 'pve',
		guests: [guest(100, 'jeux', 'pve')],
		cluster: [{ type: 'node', name: 'pve', ip: '192.0.2.4', online: 1 }],
		ips: {},
		share: { server: '192.0.2.20', used: 20 }
	},
	'solo-2': {
		node: 'pve',
		guests: [guest(100, 'musique', 'pve')],
		cluster: [{ type: 'node', name: 'pve', ip: '192.0.2.5', online: 1 }],
		ips: {}
	}
};
const server = createServer((req, res) => {
	const [, name, path] = /^\/([^/]+)\/api2\/json(.*)$/.exec(req.url ?? '') ?? [];
	const host = HOSTS[name];
	const lxc = path?.match(/^\/nodes\/([^/]+)\/lxc\/(\d+)\/interfaces$/);
	/** @type {any} */
	let data = null;
	if (path === '/cluster/resources?type=vm') data = host.guests;
	else if (path === '/cluster/status') data = host.cluster;
	else if (path === '/storage')
		data = host.share ? [{ storage: 'backup', type: 'nfs', server: host.share.server }] : [];
	else if (path === `/nodes/${host?.node}/storage`)
		data = host.share ? [{ storage: 'backup', active: 1, total: 100, used: host.share.used }] : [];
	else if (path === `/nodes/${host?.node}/status`) data = { cpu: 0.1, memory: {}, uptime: 60 };
	else if (path?.startsWith(`/nodes/${host?.node}/rrddata`)) data = [];
	else if (lxc && lxc[1] === host.node && host.ips[lxc[2]])
		data = [{ name: 'eth0', inet: `${host.ips[lxc[2]]}/24` }];
	res.statusCode = data ? 200 : 500;
	res.end(JSON.stringify({ data }));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(undefined)));
const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());

const dir = mkdtempSync(join(tmpdir(), 'preemdesk-cluster-'));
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
		'layouts: { desktop: { columns: [1fr], widgets: [{ type: guests, col: 1 }, { type: topology, col: 1 }] } }'
	].join('\n')
);
const { fetchWidget } = await import('#lib/providers/index.server.js');
const graph = await import('#lib/providers/graph.js');
after(() => {
	server.closeAllConnections();
	server.close();
});
// À la sortie : sous Windows, supprimer le dossier que la config surveille retient le processus.
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));

test('cluster : la carte Invités compte chaque invité une fois, sous le nœud qui le porte', async () => {
	const { data } = await fetchWidget('guests@pve-a+pve-b');
	assert.deepEqual(
		data.guests.map((/** @type {any} */ g) => `${g.host}/${g.name}`),
		// Le troisième nœud n'est pas une source : ses invités restent à la première qui les rend.
		['pve-a/web', 'pve-a/cache', 'pve-b/dns']
	);
	assert.match(data.guests[2].href, /pve-b$/);
	// L'adresse des nœuds, qui identifie le cluster, reste au serveur.
	const alone = await fetchWidget('guests@pve-a');
	assert.equal(alone.data.guests.length, 3);
	assert.ok(!JSON.stringify(alone.data).includes('192.0.2.'));
});

test('hôtes séparés : mêmes numéros et même nom de nœud, chacun garde les siens', async () => {
	const { data } = await fetchWidget('guests@solo-1+solo-2');
	assert.deepEqual(
		data.guests.map((/** @type {any} */ g) => `${g.host}/${g.id}/${g.name}`),
		['solo-1/100/jeux', 'solo-2/100/musique']
	);
});

test('topologie : un cluster sans doublon, des hôtes séparés distincts', async () => {
	const { data } = await fetchWidget('topology');
	const guests = data.nodes.filter((/** @type {any} */ n) => n.guest);
	assert.deepEqual(guests.map((/** @type {any} */ n) => `${n.id} ${n.name}`).sort(), [
		'100 web',
		'201 dns',
		'301 cache',
		'solo-1/100 jeux',
		'solo-2/100 musique'
	]);
	// L'invité du second nœud est posé sur lui, à l'adresse que lui seul sait lire.
	const dns = guests.find((/** @type {any} */ n) => n.name === 'dns');
	assert.equal(graph.hostOfGuest(dns), 'pve-b/host');
	assert.equal(dns.ip, '192.0.2.201');
});

test('NAS : deux volumes du même nom sur deux machines gardent chacun leur remplissage', async () => {
	const { data } = await fetchWidget('topology');
	assert.deepEqual(
		data.nodes
			.filter((/** @type {any} */ n) => n.kind === 'nas')
			.map((/** @type {any} */ n) => [n.ip, n.full]),
		[
			['192.0.2.10', 80],
			['192.0.2.20', 20]
		]
	);
});

test('disponibilité : un invité de cluster ne compte qu’une fois', async () => {
	const { uptimeItems } = await import('#lib/history/uptime.js');
	const { clusterOf } = await import('#lib/providers/index.server.js');
	const reads = await Promise.all(
		Object.keys(HOSTS).map(async (source) => {
			const { data } = await fetchWidget(`guests@${source}`);
			return { ...data, source, cluster: clusterOf(source) };
		})
	);
	assert.deepEqual(
		uptimeItems([], reads).map((item) => item.id),
		['guest-pvea-100', 'guest-pvea-201', 'guest-pvea-301', 'guest-solo1-100', 'guest-solo2-100']
	);
});

test('topologie déjà écrite : l’autre numéro d’un invité de cluster le désigne toujours', () => {
	const guests = CLUSTER_GUESTS.map(({ vmid, ...rest }) => ({ ...rest, id: String(vmid) }));
	const cluster = {
		first: 'pve-a',
		members: [
			{ source: 'pve-a', node: 'alpha' },
			{ source: 'pve-b', node: 'beta' }
		],
		sure: true
	};
	const joined = graph.joinGuests(
		[
			{ source: 'pve-a', cluster, guests },
			{ source: 'pve-b', cluster, guests }
		],
		'pve-a'
	);
	assert.equal(joined.twins['pve-b/201'], '201');
	const written = {
		nodes: [
			{ id: 'proxy', kind: 'proxy', name: 'CADDY', guest: 'pve-b/100' },
			{ id: 'dns', kind: 'dns', name: 'DNS', guest: '201', status: 'guest:pve-b/201' }
		],
		// Chaque lien écrit deux fois, comme la détection le proposait.
		links: [
			{ from: 'proxy', to: '301', kind: 'https' },
			{ from: 'proxy', to: 'pve-b/301', kind: 'https' },
			{ from: 'proxy', to: 'pve-b/201', kind: 'dns' }
		],
		unwatched: ['pve-b/301']
	};
	const topology = graph.renameTwins(written, joined.twins);
	const built = graph.buildGraph(topology, {
		guests: joined.guests,
		hasHost: true,
		hosts: [{ id: 'pve-b/host', ip: '' }],
		unwatched: topology.unwatched
	});
	assert.deepEqual(built.nodes.map((node) => node.id).sort(), [
		'301',
		'dns',
		'host',
		'proxy',
		'pve-b/host'
	]);
	assert.deepEqual(
		built.links.map((link) => `${link.from}>${link.to}`),
		['proxy>301', 'proxy>dns']
	);
	const node = (/** @type {string} */ id) => built.nodes.find((item) => item.id === id);
	assert.equal(node('dns')?.state, 'up');
	assert.equal(node('301')?.unwatched, true);
	// Sans doublon connu, la topologie écrite passe telle quelle.
	assert.equal(graph.renameTwins(written, {}), written);
});

test('NAS : un nom nu reste un volume du premier Proxmox, un volume inconnu ne remplit rien', () => {
	const volumes = [
		{ name: 'backup', pct: 80 },
		{ name: 'pve-b/backup', pct: 20 }
	];
	const nas = (/** @type {string} */ volume) =>
		graph.buildGraph({ nodes: [{ id: 'nas', kind: 'nas', name: 'NAS', volume }] }, { volumes })
			.nodes[0].full;
	assert.deepEqual([nas('backup'), nas('pve-b/backup'), nas('pve-c/backup')], [80, 20, null]);
});
