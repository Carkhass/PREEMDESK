import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cardLink, providerInstances } from '#lib/config/instances.js';
import { createStarterPanel } from '#lib/panels.js';
import { parseFeed } from '#lib/providers/feeds.js';
import { createProxmox } from '#lib/providers/proxmox.js';
import { createSynology } from '#lib/providers/synology.js';
import { createTrueNAS } from '#lib/providers/truenas.js';
import { createUnraid } from '#lib/providers/unraid.js';
import { createZabbix } from '#lib/providers/zabbix.js';

const SECRET = 'motdepasse';
const url = `https://nom:${SECRET}@service.example`;

test('une adresse à identifiants ne devient jamais un lien', async () => {
	/** @type {any} */
	const proxmox = createProxmox({ url, node: 'n', token: 'id!t=x' }, async () => ({
		status: 200,
		body: JSON.stringify({ data: [{ vmid: 100, name: 'vm', type: 'qemu', status: 'running' }] }),
		ms: 1,
		headers: {}
	}));
	const synology = createSynology(
		{ url, login: 'a!b' },
		/** @type {any} */ (async () => ({ success: true, data: { sid: 's' } }))
	);
	const truenas = createTrueNAS(
		{ url },
		/** @type {any} */ ({ call: async () => [], realtime: async () => null })
	);
	const unraid = createUnraid({ url, key: 'k' }, /** @type {any} */ (async () => ({ data: {} })));
	const zabbix = createZabbix(
		{ url, key: 'k' },
		async (_, options) => ({
			result: JSON.parse(options.body).method.startsWith('problem')
				? [{ eventid: '1', objectid: '2', clock: '1', name: 'Panne', severity: '4' }]
				: [{ triggerid: '2', hosts: [{ name: 'nas' }] }]
		}),
		'zabbix'
	);
	const problems = await zabbix.read();
	assert.equal(problems.total, 1);
	const read = {
		proxmox: await proxmox.guests(),
		synology: await synology.guests(),
		truenas: await truenas.guests(),
		unraid: await unraid.guests(),
		zabbix: problems,
		// Une source sans page à ouvrir (`page: false`) ne suit que `href`.
		titre: cardLink('switch', providerInstances({ snmp: { host: 'sw', href: url } })),
		// Un lien relatif se résout contre l'adresse du flux.
		flux: parseFeed('<item><title>Billet</title><link>/1</link></item>', url)
	};
	for (const [name, data] of Object.entries(read))
		assert.ok(!JSON.stringify(data)?.includes(SECRET), name);
	assert.equal(read.flux.items[0].href, 'https://service.example/1');
});

test('Panels LCD : le panel de départ ne lit que le nom et le service des sources', () => {
	const providers = {
		'pve-garage': { kind: 'proxmox', url, token: 'x' },
		nut: { host: 'h' },
		weather: { city: 'Paris' },
		freebox: { url, key: 'k' }
	};
	const sent = Object.fromEntries(
		providerInstances(providers).map(({ name, kind }) => [name, { kind }])
	);
	assert.deepEqual(createStarterPanel('rack-2u', sent), createStarterPanel('rack-2u', providers));
});
