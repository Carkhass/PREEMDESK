import { test } from 'node:test';
import assert from 'node:assert/strict';
import dgram from 'node:dgram';
import rawSnmp from 'net-snmp';

/** @type {any} */
const snmp = rawSnmp;
import {
	counterDelta,
	fdbPorts,
	isSfpPort,
	mapSwitch,
	parseHostPort,
	shortPortLabel,
	switchAlerts,
	switchCard,
	toBigCounter
} from '#lib/providers/snmp.js';
import { createSnmp, readSwitch } from '#lib/providers/snmp.server.js';
import { probe } from '#lib/sources/snmp.server.js';
import { applyEdits, EditRefused } from '#lib/config/write.js';
import { planSourceEdit } from '#lib/config/sources-file.js';
import { summaryOf } from '#lib/widgets/summary.js';

test('SNMP : découpage hôte et port', () => {
	assert.deepEqual(parseHostPort('192.0.2.10'), { host: '192.0.2.10', port: 161 });
	assert.deepEqual(parseHostPort('sw-rack.lan:1161'), { host: 'sw-rack.lan', port: 1161 });
	assert.deepEqual(parseHostPort('[fd00::10]:1610'), { host: 'fd00::10', port: 1610 });
	assert.throws(() => parseHostPort('http://192.0.2.10'), /adresse invalide/);
	assert.throws(() => parseHostPort('192.0.2.10:99999'), /adresse invalide/);
	assert.throws(() => parseHostPort(''), /adresse invalide/);
});

test('SNMP : compteurs 64/32 bits, bouclage et Buffer Counter64', () => {
	const buf = Buffer.from([0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x10]);
	assert.equal(toBigCounter(buf), 0x100000010n);
	assert.equal(counterDelta(200n, 100n, 64), 100);
	// Bouclage 32 bits propre.
	assert.equal(counterDelta(50n, 0xfffffff0n, 32), 66);
	// Bouclage 64 bits propre.
	assert.equal(counterDelta(10n, 0xfffffffffffffff0n, 64), 26);
	// Saut absurde en 32 bits (redémarrage sans baisse d'uptime) : ignoré.
	assert.equal(counterDelta(10n, 0x20000000n, 32), null);
});

test('SNMP : noms courts, détection SFP et filtrage des interfaces virtuelles', () => {
	assert.equal(isSfpPort('sfp-sfpplus1', '', 10000), true);
	assert.equal(isSfpPort('Te1/0/25', '', 10000), true);
	assert.equal(isSfpPort('Gi1/0/4', '', 1000), false);
	assert.equal(shortPortLabel('Gi1/0/24', 24, false), '24');
	assert.equal(shortPortLabel('ether8', 8, false), '8');
	assert.equal(shortPortLabel('sfp-sfpplus1', 25, true), 'S1');
	assert.equal(shortPortLabel('Te1/1/2', 26, true), 'T2');
});

test('SNMP : mapSwitch calcule débits, erreurs, PoE, redémarrage et alertes', () => {
	/** @type {import('#lib/providers/snmp.js').RawSwitch} */
	const baseRaw = {
		sysName: 'sw-rack',
		sysDescr: 'MikroTik CRS326-24G-2S+RM\nRouterOS 7.16',
		uptimeSeconds: 10000,
		poe: { maxW: 130, usedW: 24.4 },
		ports: [
			{
				index: 1,
				name: 'ether1',
				type: 6,
				adminStatus: 1,
				operStatus: 1,
				speedMbps: 1000,
				inOctets: 1_000_000n,
				outOctets: 500_000n,
				counterBits: 64,
				inErrors: 0,
				outErrors: 0,
				inDiscards: 0,
				outDiscards: 0,
				alias: 'Uplink Box',
				poeStatus: null
			},
			{
				index: 2,
				name: 'ether2',
				type: 6,
				adminStatus: 1,
				operStatus: 1,
				speedMbps: 100,
				inOctets: 200_000n,
				outOctets: 10_000n,
				counterBits: 64,
				inErrors: 2,
				outErrors: 0,
				inDiscards: 0,
				outDiscards: 0,
				alias: 'Caméra Jardin',
				poeStatus: 3
			},
			{
				index: 3,
				name: 'ether3',
				type: 6,
				adminStatus: 1,
				operStatus: 2,
				speedMbps: 0,
				alias: 'PVE-01'
			},
			{
				index: 4,
				name: 'ether4',
				type: 6,
				adminStatus: 1,
				operStatus: 2,
				speedMbps: 0
			},
			{
				index: 5,
				name: 'ether5',
				type: 6,
				adminStatus: 2,
				operStatus: 2,
				speedMbps: 0
			},
			{
				index: 99,
				name: 'lo',
				type: 24,
				adminStatus: 1,
				operStatus: 1,
				speedMbps: 0
			},
			{
				index: 100,
				name: 'vlan10',
				type: 53,
				adminStatus: 1,
				operStatus: 1,
				speedMbps: 1000
			}
		]
	};

	const first = mapSwitch(baseRaw, {
		sourceName: 'sw-rack',
		version: '3',
		watch: ['ether1', 'ether3', 'ether5'],
		now: 10_000
	});
	// Interfaces virtuelles lo / vlan10 filtrées par défaut.
	assert.equal(first.data.ports.length, 5);
	assert.equal(first.data.model, 'MikroTik CRS326-24G-2S+RM');
	assert.equal(first.data.summary.up, 2);
	assert.equal(first.data.summary.watchedDown, 1);
	assert.equal(first.data.ports[0].rx, null);
	assert.equal(first.data.ports[1].poe, true);
	assert.equal(first.data.poe?.ports, 1);
	assert.equal(first.data.metrics['snmp.up'], '2/5');
	assert.equal(first.data.metrics['snmp.poe'], '24/130 W');

	// Second relevé 10 s plus tard : débits et +5 erreurs sur ether2.
	const secondRaw = {
		...baseRaw,
		uptimeSeconds: 10010,
		ports: baseRaw.ports.map((p) =>
			p.index === 1
				? { ...p, inOctets: 2_000_000n, outOctets: 750_000n }
				: p.index === 2
					? { ...p, inOctets: 300_000n, outOctets: 20_000n, inErrors: 7 }
					: p
		)
	};
	const second = mapSwitch(secondRaw, {
		sourceName: 'sw-rack',
		version: '3',
		watch: ['ether1', 'ether3', 'ether5'],
		now: 20_000,
		previous: first.snapshot
	});
	assert.equal(second.data.ports[0].rx, 100_000);
	assert.equal(second.data.ports[0].tx, 25_000);
	assert.equal(second.data.ports[1].errDelta, 5);
	assert.equal(second.data.summary.errors, 1);

	// Alertes : ether3 (surveillé tombé) + ether2 (erreurs). ether4 (libre) et ether5 (admin_down) se taisent.
	const alerts = switchAlerts([{ source: 'sw-rack', data: second.data, severity: 'critical' }]);
	assert.equal(alerts.length, 2);
	assert.equal(alerts[0].id, 'switch-err:sw-rack:ether2');
	assert.equal(alerts[0].severity, 'warning');
	assert.equal(alerts[1].id, 'switch:sw-rack:ether3');
	assert.equal(alerts[1].severity, 'critical');
	assert.equal(alerts[1].meta, 'PVE-01');

	// Redémarrage du switch (`uptimeSeconds` repart à 12) : pas de pic de débit ni de NaN.
	const afterReboot = mapSwitch(
		{ ...secondRaw, uptimeSeconds: 12 },
		{
			sourceName: 'sw-rack',
			version: '3',
			watch: ['ether1', 'ether3'],
			now: 30_000,
			previous: second.snapshot
		}
	);
	assert.equal(afterReboot.data.ports[0].rx, null);
	assert.equal(afterReboot.data.ports[1].errDelta, 0);

	// Résumé POULS.
	const sum = summaryOf('switch', { status: 'ok', data: second.data });
	assert.equal(sum.level, 'down');
	assert.match(sum.short, /ether3/);
});

test('SNMP : table d’adresses par port, Q-BRIDGE avant BRIDGE, gardée hors de la carte', () => {
	// Q-BRIDGE : VLAN puis les six octets ; le port 3 du pont est l'ifIndex 49 (un SFP).
	const fdb = fdbPorts({
		base: { 3: { 2: 49 } },
		dot1q: {
			'1.2.0.0.0.0.1': { 2: 3, 3: 3 },
			'7.2.0.0.0.0.2': { 2: 3, 3: 3 },
			'1.2.0.0.0.0.3': { 2: 5, 3: 3 },
			// Sa propre adresse (4), une entrée invalide (2), un port nul : ignorées.
			'1.2.0.0.0.0.4': { 2: 5, 3: 4 },
			'1.2.0.0.0.0.5': { 2: 5, 3: 2 },
			'1.2.0.0.0.0.6': { 2: 0, 3: 3 },
			'1.300.0.0.0.0': { 2: 5, 3: 3 }
		},
		dot1d: { '2.0.0.0.0.9': { 2: 1, 3: 3 } }
	});
	// Sans dot1dBasePortIfIndex pour le port 5, le port du pont vaut l'ifIndex.
	assert.deepEqual(fdb, {
		49: ['02:00:00:00:00:01', '02:00:00:00:00:02'],
		5: ['02:00:00:00:00:03']
	});
	// Sans Q-BRIDGE, BRIDGE-MIB ; sans état, l'adresse est gardée.
	assert.deepEqual(fdbPorts({ dot1d: { '2.0.0.0.0.9': { 2: 1 } } }), { 1: ['02:00:00:00:00:09'] });
	assert.deepEqual(fdbPorts({}), {});

	const card = switchCard({ name: 'sw', ports: [], macs: fdb });
	assert.equal('macs' in card, false);
	assert.equal(card.name, 'sw');
});

test('SNMP : écriture YAML pour options.compact (cardSwitch) et providers.<source>.watch (switchWatch)', () => {
	const yaml = `providers:
  sw-rack: { kind: snmp, host: 192.0.2.10, community: "\${SW_RACK_COMMUNITY}" }
  proxmox: { url: https://192.0.2.2:8006, node: pve, token: "\${PVE_TOKEN}" }
layouts:
  desktop:
    plateau: { cols: 48, rows: 24 }
    widgets:
      - { type: switch, sources: [sw-rack], x: 0, y: 0, w: 24, h: 13 }
`;
	const compactOn = applyEdits(yaml, {
		cardSwitch: { desk: 'main', layout: 'desktop', index: 0, compact: true }
	});
	assert.match(compactOn, /options: \{ compact: true \}/);

	const compactOff = applyEdits(compactOn, {
		cardSwitch: { desk: 'main', layout: 'desktop', index: 0, compact: false }
	});
	assert.doesNotMatch(compactOff, /compact/);

	const watched = applyEdits(yaml, {
		switchWatch: { source: 'sw-rack', watch: ['Gi1/0/1', 'Gi1/0/2', 'Gi1/0/1'] }
	});
	assert.match(watched, /watch: \[ Gi1\/0\/1, Gi1\/0\/2 \]/);

	const cleared = applyEdits(watched, {
		switchWatch: { source: 'sw-rack', watch: [] }
	});
	assert.doesNotMatch(cleared, /watch:/);

	// Refus sur une source qui n'est pas SNMP.
	assert.throws(
		() => applyEdits(yaml, { switchWatch: { source: 'proxmox', watch: ['eth0'] } }),
		EditRefused
	);

	// Changer l'hôte SNMP exige de ressaisir la communauté secrète.
	const moved = planSourceEdit(
		yaml,
		'sw-rack',
		{ host: '192.0.2.99', version: '2c', community: '' },
		{ SW_RACK_COMMUNITY: 'secret-ro' },
		{},
		'snmp'
	);
	assert.ok(moved.errors.some((e) => e.field === 'community'));
});

test('SNMP : relevé UDP réel v2c (SNMPv2-MIB + IF-MIB + ifXTable + PoE) et test de connexion', async () => {
	// Réserve un port UDP libre (> 1024, fonctionne aussi sans root sous Linux).
	const port = await new Promise((resolve, reject) => {
		const sock = dgram.createSocket('udp4');
		sock.once('error', reject);
		sock.bind(0, '127.0.0.1', () => {
			const assigned = sock.address().port;
			sock.close(() => resolve(assigned));
		});
	});

	let inCounter = 10_000;
	let outCounter = 5_000;

	/** @type {any} */
	const agent = snmp.createAgent(
		{ port, address: '127.0.0.1', transport: 'udp4', disableAuthorization: false },
		(/** @type {unknown} */ err) => {
			if (err) throw err;
		}
	);
	const authorizer = agent.getAuthorizer();
	authorizer.addCommunity('public');
	authorizer.addUser({
		name: 'preemdesk',
		level: snmp.SecurityLevel.authPriv,
		authProtocol: snmp.AuthProtocols.sha256,
		authKey: 'auth-secret-1234',
		privProtocol: snmp.PrivProtocols.aes,
		privKey: 'priv-secret-5678'
	});
	// Attend que le socket UDP de l'agent soit effectivement à l'écoute.
	await new Promise((resolve, reject) => {
		const sock = Object.values(agent.listener.sockets)[0];
		if (!sock) return resolve(undefined);
		try {
			sock.address();
			return resolve(undefined);
		} catch {
			sock.once('listening', () => resolve(undefined));
			sock.once('error', reject);
		}
	});

	try {
		const ro = snmp.MaxAccess['read-only'];
		const mib = /** @type {any} */ (agent).getMib();
		const scalar = (
			/** @type {string} */ name,
			/** @type {string} */ oid,
			/** @type {number} */ type,
			/** @type {any} */ val
		) => {
			mib.registerProvider({
				name,
				type: snmp.MibProviderType.Scalar,
				oid,
				scalarType: type,
				maxAccess: ro
			});
			mib.setScalarValue(name, val);
		};
		scalar(
			'sysDescr',
			'1.3.6.1.2.1.1.1',
			snmp.ObjectType.OctetString,
			'MikroTik CRS326 Test Switch'
		);
		scalar('sysUpTime', '1.3.6.1.2.1.1.3', snmp.ObjectType.TimeTicks, 8640000);
		scalar('sysName', '1.3.6.1.2.1.1.5', snmp.ObjectType.OctetString, 'sw-lab');

		mib.registerProvider({
			name: 'ifTable',
			type: snmp.MibProviderType.Table,
			oid: '1.3.6.1.2.1.2.2.1',
			maxAccess: ro,
			tableColumns: [
				{ number: 1, name: 'ifIndex', type: snmp.ObjectType.Integer, maxAccess: ro },
				{ number: 2, name: 'ifDescr', type: snmp.ObjectType.OctetString, maxAccess: ro },
				{ number: 3, name: 'ifType', type: snmp.ObjectType.Integer, maxAccess: ro },
				{ number: 5, name: 'ifSpeed', type: snmp.ObjectType.Gauge, maxAccess: ro },
				{ number: 7, name: 'ifAdminStatus', type: snmp.ObjectType.Integer, maxAccess: ro },
				{ number: 8, name: 'ifOperStatus', type: snmp.ObjectType.Integer, maxAccess: ro },
				{ number: 10, name: 'ifInOctets', type: snmp.ObjectType.Counter, maxAccess: ro },
				{ number: 13, name: 'ifInDiscards', type: snmp.ObjectType.Counter, maxAccess: ro },
				{ number: 14, name: 'ifInErrors', type: snmp.ObjectType.Counter, maxAccess: ro },
				{ number: 16, name: 'ifOutOctets', type: snmp.ObjectType.Counter, maxAccess: ro },
				{ number: 19, name: 'ifOutDiscards', type: snmp.ObjectType.Counter, maxAccess: ro },
				{ number: 20, name: 'ifOutErrors', type: snmp.ObjectType.Counter, maxAccess: ro }
			],
			tableIndex: [{ columnName: 'ifIndex' }]
		});
		mib.addTableRow('ifTable', [
			1,
			'ether1',
			6,
			1000000000,
			1,
			1,
			inCounter,
			0,
			0,
			outCounter,
			0,
			0
		]);
		mib.addTableRow('ifTable', [2, 'ether2', 6, 0, 1, 2, 0, 0, 0, 0, 0, 0]);

		mib.registerProvider({
			name: 'ifXTable',
			type: snmp.MibProviderType.Table,
			oid: '1.3.6.1.2.1.31.1.1.1',
			maxAccess: ro,
			tableColumns: [
				{ number: 1, name: 'ifName', type: snmp.ObjectType.OctetString, maxAccess: ro },
				{ number: 6, name: 'ifHCInOctets', type: snmp.ObjectType.Counter64, maxAccess: ro },
				{ number: 10, name: 'ifHCOutOctets', type: snmp.ObjectType.Counter64, maxAccess: ro },
				{ number: 15, name: 'ifHighSpeed', type: snmp.ObjectType.Gauge, maxAccess: ro },
				{ number: 18, name: 'ifAlias', type: snmp.ObjectType.OctetString, maxAccess: ro },
				{ number: 99, name: 'ifIndex', type: snmp.ObjectType.Integer, maxAccess: ro }
			],
			tableIndex: [{ columnName: 'ifIndex' }]
		});
		const c64 = (/** @type {number} */ n) => {
			const b = Buffer.alloc(8);
			b.writeBigUInt64BE(BigInt(n));
			return b;
		};
		mib.addTableRow('ifXTable', [
			'ether1',
			c64(inCounter),
			c64(outCounter),
			1000,
			'Proxmox LAN',
			1
		]);
		mib.addTableRow('ifXTable', ['ether2', c64(0), c64(0), 0, 'Libre', 2]);

		mib.registerProvider({
			name: 'pethMainPseTable',
			type: snmp.MibProviderType.Table,
			oid: '1.3.6.1.2.1.105.1.3.1.1',
			maxAccess: ro,
			tableColumns: [
				{ number: 1, name: 'pethMainPseGroupIndex', type: snmp.ObjectType.Integer, maxAccess: ro },
				{ number: 2, name: 'pethMainPsePower', type: snmp.ObjectType.Gauge, maxAccess: ro },
				{
					number: 4,
					name: 'pethMainPseConsumptionPower',
					type: snmp.ObjectType.Gauge,
					maxAccess: ro
				}
			],
			tableIndex: [{ columnName: 'pethMainPseGroupIndex' }]
		});
		mib.addTableRow('pethMainPseTable', [1, 120, 18]);

		// BRIDGE-MIB : le port 1 du pont est l'ifIndex 1, deux adresses apprises derrière, celle du switch ignorée.
		mib.registerProvider({
			name: 'dot1dBasePortTable',
			type: snmp.MibProviderType.Table,
			oid: '1.3.6.1.2.1.17.1.4.1',
			maxAccess: ro,
			tableColumns: [
				{ number: 1, name: 'dot1dBasePort', type: snmp.ObjectType.Integer, maxAccess: ro },
				{ number: 2, name: 'dot1dBasePortIfIndex', type: snmp.ObjectType.Integer, maxAccess: ro }
			],
			tableIndex: [{ columnName: 'dot1dBasePort' }]
		});
		mib.addTableRow('dot1dBasePortTable', [1, 1]);
		mib.registerProvider({
			name: 'dot1dTpFdbTable',
			type: snmp.MibProviderType.Table,
			oid: '1.3.6.1.2.1.17.4.3.1',
			maxAccess: ro,
			tableColumns: [
				{ number: 1, name: 'dot1dTpFdbAddress', type: snmp.ObjectType.OctetString, maxAccess: ro },
				{ number: 2, name: 'dot1dTpFdbPort', type: snmp.ObjectType.Integer, maxAccess: ro },
				{ number: 3, name: 'dot1dTpFdbStatus', type: snmp.ObjectType.Integer, maxAccess: ro }
			],
			tableIndex: [{ columnName: 'dot1dTpFdbAddress', implied: true }]
		});
		const mac = (/** @type {string} */ text) =>
			Buffer.from(text.split(':').map((h) => parseInt(h, 16)));
		mib.addTableRow('dot1dTpFdbTable', [mac('02:00:00:00:00:0a'), 1, 3]);
		mib.addTableRow('dot1dTpFdbTable', [mac('02:00:00:00:00:0b'), 1, 3]);
		mib.addTableRow('dot1dTpFdbTable', [mac('02:00:00:00:00:ff'), 0, 4]);

		// 1. Relevé SNMPv2c réel.
		const cfg = {
			host: `127.0.0.1:${port}`,
			version: '2c',
			community: 'public',
			watch: ['ether1']
		};
		const raw = await readSwitch(cfg, 2000);
		assert.equal(raw.sysName, 'sw-lab');
		assert.equal(raw.ports.length, 2);
		assert.equal(raw.ports[0].alias, 'Proxmox LAN');
		assert.equal(raw.poe?.maxW, 120);
		assert.equal(raw.poe?.usedW, 18);
		assert.deepEqual(raw.fdb, { 1: ['02:00:00:00:00:0a', '02:00:00:00:00:0b'] });

		// 2. Test du bouton TESTER dans /settings (v2c).
		const probed = await probe(cfg, (e) => String(e));
		assert.equal(probed.ok, true);
		assert.match(probed.message, /sw-lab/);
		assert.match(probed.message, /1\/2 ports actifs/);
		assert.match(probed.message, /PoE 18 W/);

		// 3. Relevé SNMPv3 réel (authPriv SHA-256 + AES-128).
		const cfgV3 = {
			host: `127.0.0.1:${port}`,
			version: '3',
			user: 'preemdesk',
			level: 'authPriv',
			authProtocol: 'sha256',
			authKey: 'auth-secret-1234',
			privProtocol: 'aes',
			privKey: 'priv-secret-5678',
			watch: ['ether1']
		};
		const rawV3 = await readSwitch(cfgV3, 2000);
		assert.equal(rawV3.sysName, 'sw-lab');
		assert.equal(rawV3.ports[0].name, 'ether1');

		// 4. Lecteur stateful sur un relevé réel.
		const read = createSnmp(cfgV3, 'sw-lab');
		const r1 = await read();
		assert.equal(r1.summary.up, 1);
		assert.equal(r1.ports[0].watched, true);
		assert.equal(r1.version, '3');
	} finally {
		/** @type {any} */ (agent)?.close();
	}
});
