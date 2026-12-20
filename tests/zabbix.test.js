import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as v from 'valibot';
import { buildAlerts } from '#lib/providers/alerts.js';
import {
	createZabbix,
	mapZabbixProblems,
	zabbixAlerts,
	zabbixEndpoint,
	zabbixRpc
} from '#lib/providers/zabbix.js';
import zabbixSource from '#lib/sources/zabbix.js';

test('Zabbix : normalisation endpoint et repli automatique Bearer -> auth (Zabbix 6.0 LTS)', async () => {
	assert.equal(zabbixEndpoint('http://192.0.2.10:8080/'), 'http://192.0.2.10:8080/api_jsonrpc.php');
	assert.equal(
		zabbixEndpoint('https://zabbix.local/api_jsonrpc.php'),
		'https://zabbix.local/api_jsonrpc.php'
	);

	/** @type {{ headers: Record<string, string>, body: any }[]} */
	const calls = [];
	const legacyServer = async (/** @type {string} */ _url, /** @type {any} */ options) => {
		const body = JSON.parse(options.body);
		calls.push({ headers: options.headers, body });
		// Simule Zabbix 6.0 LTS qui refuse l'absence de `auth` dans le corps.
		if (!body.auth) {
			return {
				jsonrpc: '2.0',
				error: { code: -32602, message: 'Invalid params.', data: 'Not authorized.' },
				id: 1
			};
		}
		return { jsonrpc: '2.0', result: [{ eventid: '101' }], id: 1 };
	};

	const state = { useLegacyAuth: false };
	const res1 = await zabbixRpc(
		{ url: 'http://192.0.2.10', key: 'tok-60' },
		'problem.get',
		{ limit: 1 },
		legacyServer,
		state
	);
	assert.equal(res1.length, 1);
	assert.equal(state.useLegacyAuth, true);
	assert.equal(calls.length, 2);
	assert.equal(calls[0].headers.Authorization, 'Bearer tok-60');
	assert.equal(calls[1].body.auth, 'tok-60');

	// L'appel suivant utilise directement le mode legacy sans double aller-retour.
	await zabbixRpc(
		{ url: 'http://192.0.2.10', key: 'tok-60' },
		'problem.get',
		{ limit: 1 },
		legacyServer,
		state
	);
	assert.equal(calls.length, 3);
	assert.equal(calls[2].body.auth, 'tok-60');
});

test('Zabbix : filtrage gravité, maintenance (suppressed), acquittés et résolution des hôtes', async () => {
	const nowSec = 1_700_000_000;
	const mapped = mapZabbixProblems(
		[
			{
				eventid: '10',
				objectid: '501',
				clock: String(nowSec - 3600),
				name: 'ZFS pool degraded',
				severity: '5',
				acknowledged: '0',
				suppressed: '0'
			},
			{
				eventid: '11',
				objectid: '502',
				clock: String(nowSec - 120),
				name: 'High CPU load',
				severity: '2',
				acknowledged: '1',
				suppressed: '0'
			},
			{
				eventid: '12',
				objectid: '503',
				clock: String(nowSec - 60),
				name: 'Info notice',
				severity: '1',
				acknowledged: '0',
				suppressed: '0'
			},
			{
				eventid: '13',
				objectid: '504',
				clock: String(nowSec - 60),
				name: 'Maintenance task',
				severity: '4',
				acknowledged: '0',
				suppressed: '1'
			}
		],
		[
			{ triggerid: '501', hosts: [{ host: 'nas01', name: 'NAS-01' }] },
			{ triggerid: '502', hosts: [{ host: 'pve01', name: 'PVE-01' }] }
		],
		{ minSeverity: 2, ignoreAck: false, baseUrl: 'https://zabbix.local', nowSec }
	);

	assert.equal(mapped.total, 2);
	assert.equal(mapped.critical, 1);
	assert.equal(mapped.warning, 1);
	assert.equal(mapped.problems[0].host, 'NAS-01');
	assert.equal(
		mapped.problems[0].href,
		'https://zabbix.local/tr_events.php?triggerid=501&eventid=10'
	);
	assert.equal(mapped.problems[1].acknowledged, true);

	// Avec ignoreAck: true, seul le problème non acquitté reste.
	const unack = mapZabbixProblems(
		[
			{
				eventid: '10',
				objectid: '501',
				name: 'A',
				severity: '4',
				acknowledged: '0',
				suppressed: '0'
			},
			{
				eventid: '11',
				objectid: '502',
				name: 'B',
				severity: '3',
				acknowledged: '1',
				suppressed: '0'
			}
		],
		[],
		{ minSeverity: 2, ignoreAck: true }
	);
	assert.equal(unack.total, 1);
	assert.equal(unack.problems[0].id, '10');
});

test('Zabbix : createZabbix + zabbixAlerts + intégration buildAlerts et schéma', async () => {
	const parsed = v.safeParse(zabbixSource.schema, {
		url: 'https://zabbix.local',
		key: 'secret-token',
		minSeverity: 3,
		ignoreAck: true
	});
	assert.equal(parsed.success, true);
	if (parsed.success) assert.equal(parsed.output.minSeverity, '3');

	const json = async (/** @type {string} */ _url, /** @type {any} */ options) => {
		const { method } = JSON.parse(options.body);
		if (method === 'problem.get') {
			return {
				jsonrpc: '2.0',
				result: [
					{
						eventid: '9001',
						objectid: '701',
						clock: String(Math.floor(Date.now() / 1000) - 600),
						name: 'Disk SMART failure',
						severity: '4',
						acknowledged: '0',
						suppressed: '0'
					},
					{
						eventid: '9002',
						objectid: '702',
						clock: String(Math.floor(Date.now() / 1000) - 300),
						name: 'Memory usage > 85%',
						severity: '2',
						acknowledged: '0',
						suppressed: '0'
					}
				],
				id: 1
			};
		}
		if (method === 'trigger.get') {
			return {
				jsonrpc: '2.0',
				result: [
					{ triggerid: '701', hosts: [{ host: 'nas', name: 'unraid-nas' }] },
					{ triggerid: '702', hosts: [{ host: 'pve', name: 'pve-01' }] }
				],
				id: 1
			};
		}
		throw new Error(`Unexpected method ${method}`);
	};

	const client = createZabbix({ url: 'https://zabbix.local', key: 'tok' }, json, 'zabbix');
	const data = await client.read();
	assert.equal(data.total, 2);

	const alerts = buildAlerts({
		zabbix: [{ source: 'zabbix', data, severity: 'critical' }]
	});
	assert.equal(alerts.length, 2);
	assert.equal(alerts[0].id, 'zabbix:zabbix:9001');
	assert.equal(alerts[0].severity, 'critical');
	assert.equal(alerts[0].title, 'unraid-nas : Disk SMART failure');
	assert.equal(alerts[1].severity, 'warning');

	// Plafonnement de la gravité de la source à warning : même High/Disaster descend en warning.
	const capped = zabbixAlerts([{ source: 'zabbix', data, severity: 'warning' }]);
	assert.ok(capped.every((a) => a.severity === 'warning'));

	// Probe vérifie le comptage.
	const probed = await client.probe();
	assert.equal(probed.count, 2);
});
