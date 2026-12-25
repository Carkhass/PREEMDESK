import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	automationsAlerts,
	mapGitlab,
	mapN8n,
	mapWoodpecker,
	mergeAutomations
} from '#lib/providers/automations.js';
import { mapOllama, mergeOllama } from '#lib/providers/ollama.js';
import { mapIncus, mapXcpng } from '#lib/providers/incus-xcpng.js';
import {
	mapMikrotik,
	mapPfsense,
	mikrotikCounters,
	pfsenseCounters
} from '#lib/providers/routers-ext.js';
import { mapWgeasy } from '#lib/providers/remote.js';
import { certificateAlerts, mapRdapDomain } from '#lib/providers/certificates.js';
import { domainsOf } from '#lib/providers/certificates.server.js';
import { parseConfigText } from '#lib/config/parse.js';

const NOW = Date.UTC(2026, 6, 15, 12, 0, 0);

test('CI / Automatisations : GitLab CI, Woodpecker, n8n + alertes', () => {
	const gl = mapGitlab(
		[
			{
				project: { id: 1, path_with_namespace: 'lab/infra', web_url: 'https://gl/lab/infra' },
				pipelines: [
					{
						id: 9,
						status: 'failed',
						ref: 'main',
						duration: 92,
						updated_at: new Date(NOW - 3600_000).toISOString()
					}
				]
			}
		],
		[{ online: true }, { online: false }],
		'gitlab',
		{ now: NOW }
	);
	const wp = mapWoodpecker(
		[
			{
				repo: { id: 2, full_name: 'lab/site' },
				pipelines: [{ number: 12, status: 'success', branch: 'main', started: 100, finished: 135 }]
			}
		],
		'woodpecker',
		{ href: 'https://ci.example.com', now: NOW }
	);
	const n8n = mapN8n(
		[{ id: '10', name: 'Notify Backup', active: true }],
		[{ workflowId: '10', status: 'error', stoppedAt: new Date(NOW - 1200_000).toISOString() }],
		'n8n',
		{ href: 'https://n8n.example.com', now: NOW }
	);
	const card = mergeAutomations([gl, wp, n8n]);
	assert.equal(card.hasCi, true);
	assert.equal(card.hasN8n, true);
	assert.equal(card.runnersOnline, 1);
	assert.equal(card.failures24h, 2);

	const alerts = automationsAlerts(card);
	assert.equal(alerts.length, 1);
	assert.equal(alerts[0].id, 'automations:failed');
});

test('IA Locale : Ollama / Open WebUI VRAM et fusion', () => {
	const ol = mapOllama(
		{
			ps: {
				models: [
					{
						name: 'qwen2.5:14b',
						size: 10 * 1024 ** 3,
						size_vram: 9 * 1024 ** 3,
						context_length: 16384,
						details: { parameter_size: '14B', quantization_level: 'Q4_K_M' }
					}
				]
			},
			tags: { models: [{ name: 'a' }, { name: 'b' }] }
		},
		'ollama-gpu',
		{ vramGb: 24 }
	);
	const merged = mergeOllama([ol]);
	assert.equal(merged?.runningCount, 1);
	assert.equal(merged?.installedCount, 2);
	assert.equal(merged?.totalVramBytes, 24 * 1024 ** 3);
});

test('Hyperviseurs & Réseau alternatifs : Incus, XCP-ng, pfSense, MikroTik, wg-easy, RDAP', () => {
	const inc = mapIncus(
		{
			info: {
				metadata: {
					environment: { server_name: 'incus-01', server: 'Incus', server_version: '6.8' }
				}
			},
			resources: {
				metadata: {
					memory: { total: 64 * 1024 ** 3, used: 16 * 1024 ** 3 },
					cpu: { total: 8 },
					load: { average_1min: 1.6 }
				}
			},
			instances: [
				{
					name: 'reverse-proxy',
					type: 'container',
					status: 'Running',
					state: {
						network: {
							eth0: { addresses: [{ family: 'inet', scope: 'global', address: '192.168.1.40' }] }
						}
					}
				}
			],
			pools: [{ name: 'zfs-nvme', status: 'Created' }],
			poolStates: { 'zfs-nvme': { space: { total: 1000, used: 250 } } }
		},
		'incus'
	);
	assert.equal(inc.node.name, 'INCUS-01');
	assert.equal(inc.guests.guests[0].kind, 'ct');
	assert.equal(inc.storage.volumes[0].pct, 25);

	const xo = mapXcpng(
		{
			hosts: [
				{
					name_label: 'xcp-lab',
					memory: { size: 32000, usage: 16000 },
					$metrics: { cpuUsage: 0.35 }
				}
			],
			vms: [
				{
					uuid: 'u1',
					name_label: 'ubuntu-vm',
					power_state: 'Running',
					addresses: { '0/ipv4/0': '10.0.0.5' }
				}
			],
			srs: [{ name_label: 'Local storage', size: 2000, physical_usage: 1000, type: 'lvm' }]
		},
		'xcpng'
	);
	assert.equal(xo.node.cpu, 35);
	assert.equal(xo.guests.guests[0].kind, 'vm');

	const pfIfaces = {
		data: [{ name: 'wan', status: 'up', ipaddr: '82.10.20.30', inbytes: 1000, outbytes: 500 }]
	};
	assert.deepEqual(pfsenseCounters(pfIfaces), { rx: 1000, tx: 500 });
	const pf = mapPfsense({
		system: { data: { platform: 'pfSense Plus', uptime: 86400 } },
		interfaces: pfIfaces,
		gateways: { data: [{ status_translated: 'Online' }] },
		rate: { down: 100, up: 50 }
	});
	assert.equal(pf.state, 'up');
	assert.equal(pf.wanIp, '82.10.20.30');

	const rosIfaces = [{ name: 'ether1-wan', running: 'true', 'rx-byte': '4000', 'tx-byte': '2000' }];
	assert.deepEqual(mikrotikCounters(rosIfaces), { rx: 4000, tx: 2000 });
	const ros = mapMikrotik({
		resource: { 'board-name': 'RB5009UG+S+', uptime: '2d04:10:00' },
		interfaces: rosIfaces,
		addresses: [{ interface: 'ether1-wan', address: '198.51.100.2/24' }],
		leases: [
			{
				'host-name': 'nas',
				'mac-address': 'AA:BB:CC:DD:EE:FF',
				address: '192.168.88.10',
				status: 'bound'
			}
		],
		rate: { down: 200, up: 80 }
	});
	assert.equal(ros.wanIp, '198.51.100.2');
	assert.equal(ros.devices?.online, 1);

	const wg = mapWgeasy(
		[
			{
				id: '1',
				name: 'laptop',
				address: '10.8.0.2',
				enabled: true,
				latestHandshakeAt: new Date(NOW - 60_000).toISOString()
			},
			{
				id: '2',
				name: 'phone',
				address: '10.8.0.3',
				enabled: true,
				latestHandshakeAt: new Date(NOW - 3600_000).toISOString()
			}
		],
		NOW
	);
	assert.equal(wg.online, 1);
	assert.equal(wg.total, 2);

	const dom = mapRdapDomain(
		'monlab.fr',
		{
			events: [
				{ eventAction: 'expiration', eventDate: new Date(NOW + 12 * 86_400_000).toISOString() }
			],
			entities: [{ roles: ['registrar'], vcardArray: ['vcard', [['fn', {}, 'text', 'OVH sas']]] }]
		},
		NOW
	);
	assert.equal(dom.state, 'soon');
	assert.equal(dom.registrar, 'OVH sas');
	const certAlert = certificateAlerts({ total: 0, expired: 0, soon: 0, rows: [], domains: [dom] });
	assert.equal(certAlert.length, 1);
	assert.equal(certAlert[0].id, 'domain:monlab.fr');
});

test('compat YAML : une source existante nommée comme un nouveau provider (ex. syncthing: { kind: api }) reste valide', () => {
	const yaml = `
providers:
  syncthing: { kind: api, url: "http://192.0.2.1:8384/rest/db/completion", header: X-API-Key, key: "secret" }
layouts:
  desktop: { columns: [1fr], widgets: [] }
`;
	const parsed = parseConfigText(yaml, {});
	assert.deepEqual(parsed.errors, []);
});

test('RDAP domainsOf : suit la redirection 302 de rdap.org et envoie User-Agent', async () => {
	/** @type {Array<{ url: string, ua?: string }>} */
	const calls = [];
	/**
	 * @param {string} url
	 * @param {{ headers?: Record<string, string> }} [options]
	 * @returns {Promise<any>}
	 */
	const mockRequest = async (url, options = {}) => {
		calls.push({ url, ua: options?.headers?.['User-Agent'] });
		if (url.startsWith('https://rdap.org/domain/')) {
			return {
				status: 302,
				body: '',
				ms: 10,
				headers: { location: 'https://rdap.verisign.com/com/v1/domain/example.com' }
			};
		}
		return {
			status: 200,
			ms: 15,
			headers: {},
			body: JSON.stringify({
				events: [{ eventAction: 'expiration', eventDate: '2030-01-01T00:00:00Z' }],
				entities: [{ roles: ['registrar'], vcardArray: ['vcard', [['fn', {}, 'text', 'TestReg']]] }]
			})
		};
	};
	const [res] = await domainsOf(['example.com'], /** @type {any} */ (mockRequest));
	assert.equal(calls.length, 2);
	assert.equal(calls[0].ua, 'preemdesk');
	assert.equal(calls[1].url, 'https://rdap.verisign.com/com/v1/domain/example.com');
	assert.equal(res.registrar, 'TestReg');
	assert.equal(res.expiresAt, '2030-01-01T00:00:00Z');
	assert.equal(res.state, 'ok');
});
