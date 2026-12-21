import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	arpDevices,
	deviceSummary,
	devicesOf,
	freeboxDevices,
	leaseDevices,
	macOf,
	nameDevices,
	routerCard
} from '#lib/providers/devices.js';
import { parseConfigText } from '#lib/config/parse.js';

test('appareils : la Freebox dit la classe, le lien, la borne, le signal et le débit Wi-Fi', () => {
	// La forme vue sur une Delta : `uid` en texte, le répéteur listé comme un appareil (`freebox_wifi`).
	const [phone, tv, unknown, repeater] = freeboxDevices([
		{
			id: 'ether-aa:bb:cc:dd:ee:01',
			primary_name: 'Téléphone',
			host_type: 'smartphone',
			l2ident: { id: 'AA:BB:CC:DD:EE:01', type: 'mac_address' },
			l3connectivities: [
				{ addr: 'fe80::1', af: 'ipv6', active: true },
				{ addr: '192.0.2.9', af: 'ipv4', active: false },
				{ addr: '192.0.2.10', af: 'ipv4', active: true }
			],
			active: true,
			access_point: {
				type: 'repeater',
				uid: 'r2',
				connectivity_type: 'wifi',
				// Vu de la borne : elle envoie 776 320 o/s à l'appareil et en reçoit 1 024.
				tx_rate: 776320,
				rx_rate: 1024,
				wifi_information: { signal: -61 }
			}
		},
		{
			primary_name: '',
			vendor_name: 'Samsung',
			host_type: 'television',
			l2ident: [{ id: 'aa-bb-cc-dd-ee-02' }],
			reachable: true,
			// Un appareil câblé : ses compteurs sont ceux de son port, aucun débit à lui seul.
			access_point: { type: 'gateway', connectivity_type: 'ethernet', rx_bytes: 9, tx_bytes: 9 }
		},
		{ id: 'ether-x', host_type: 'car', l2ident: { id: 'pas une mac' } },
		{ primary_name: 'Répéteur', host_type: 'freebox_wifi', active: true },
		null
	]);
	assert.deepEqual(phone, {
		mac: 'aa:bb:cc:dd:ee:01',
		name: 'Téléphone',
		ip: '192.0.2.10',
		kind: 'phone',
		link: 'wifi',
		ap: 'repeater:r2',
		signal: -61,
		online: true,
		down: 776320,
		up: 1024
	});
	assert.deepEqual(
		[tv.name, tv.mac, tv.kind, tv.link, tv.ap, tv.ip, tv.down, tv.up],
		['Samsung', 'aa:bb:cc:dd:ee:02', 'tv', 'wired', 'box', null, null, null]
	);
	// Un type inconnu, ni MAC ni borne : l'appareil reste, hors ligne, dans « autres ».
	assert.deepEqual(
		[unknown.name, unknown.mac, unknown.kind, unknown.link, unknown.online],
		['ether-x', null, 'other', null, false]
	);
	assert.equal(repeater.kind, 'network');
});

test('appareils : baux DHCP et table ARP, présents, nommés par défaut à leur adresse', () => {
	const [lease, bare] = leaseDevices([
		{ macaddr: 'AA:BB:CC:DD:EE:03', hostname: 'tv', ipaddr: '192.0.2.40' },
		{ macaddr: 'AA:BB:CC:DD:EE:04', ipaddr: '192.0.2.41' }
	]);
	assert.deepEqual(
		[lease.mac, lease.name, lease.ip, lease.online],
		['aa:bb:cc:dd:ee:03', 'tv', '192.0.2.40', true]
	);
	assert.equal(bare.name, '192.0.2.41');
	assert.deepEqual(
		arpDevices([{ mac: 'zz', hostname: '' }]).map((d) => [d.mac, d.name]),
		[[null, 'zz']]
	);
	assert.equal(macOf(' AA-BB-CC-DD-EE-FF '), 'aa:bb:cc:dd:ee:ff');
	assert.equal(macOf('aa:bb:cc:dd:ee'), null);
});

test('appareils : les noms du YAML, le résumé de la carte, la liste gardée au serveur', () => {
	const list = [
		...freeboxDevices([
			{
				primary_name: 'android-1f2e',
				l2ident: { id: 'aa:bb:cc:dd:ee:01' },
				active: true,
				access_point: { connectivity_type: 'wifi' }
			},
			{ primary_name: 'NAS', l2ident: { id: 'aa:bb:cc:dd:ee:02' }, active: true },
			{ primary_name: 'Vieux PC', l2ident: { id: 'aa:bb:cc:dd:ee:03' } }
		])
	];
	const named = nameDevices(list, {
		'AA-BB-CC-DD-EE-01': 'Téléphone de Sam',
		'aa:bb:cc:dd:ee:02': { kind: 'server' },
		'aa:bb:cc:dd:ee:99': 'Absent'
	});
	assert.deepEqual(
		named.map((d) => [d.name, d.kind]),
		[
			['Téléphone de Sam', 'other'],
			['NAS', 'server'],
			['Vieux PC', 'other']
		]
	);
	assert.equal(nameDevices(list, undefined), list);
	assert.deepEqual(deviceSummary(named), {
		online: 2,
		known: 3,
		wifi: 1,
		names: ['NAS', 'Téléphone de Sam']
	});
	// Aucune source ne dit le lien : le compte du Wi-Fi est inconnu, pas nul.
	assert.equal(deviceSummary(leaseDevices([{ hostname: 'tv' }])).wifi, null);

	const read = { state: 'up', devices: devicesOf(list) };
	assert.equal(read.devices?.list.length, 3);
	const card = routerCard(read, { 'aa:bb:cc:dd:ee:01': 'Téléphone de Sam' });
	assert.deepEqual(card.devices, {
		online: 2,
		known: 3,
		wifi: 1,
		names: ['NAS', 'Téléphone de Sam']
	});
	assert.equal(card.state, 'up');
	// UniFi ne donne que des comptes : rien à nommer, le relevé passe tel quel.
	const unifi = { devices: { online: 4, known: 4, wifi: 2, names: [] } };
	assert.equal(routerCard(unifi, {}), unifi);
	assert.equal(devicesOf(null), null);
});

test('config : devices, des adresses MAC, un nom ou un nom et une classe', () => {
	const base = 'layouts:\n  desktop:\n    columns: [1fr]\n    widgets: []\n';
	const ok = parseConfigText(
		`devices:\n  'aa:bb:cc:dd:ee:01': Télé du salon\n  'AA-BB-CC-DD-EE-02': { name: Prise, kind: home }\n${base}`,
		{}
	);
	assert.deepEqual(ok.errors, []);
	assert.deepEqual(ok.config.devices, {
		'aa:bb:cc:dd:ee:01': 'Télé du salon',
		'AA-BB-CC-DD-EE-02': { name: 'Prise', kind: 'home' }
	});
	assert.ok(parseConfigText(`devices:\n  salon: Télé\n${base}`, {}).errors.length);
	assert.ok(
		parseConfigText(`devices:\n  'aa:bb:cc:dd:ee:01': { kind: frigo }\n${base}`, {}).errors.length
	);
});
