import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diskAlerts, mapProxmoxDisks } from '#lib/providers/disks.js';
import { synologyDisks } from '#lib/providers/synology.js';
import { mapUnraidStorage } from '#lib/providers/unraid.js';

test('Disques Proxmox : verdict SMART, usure d’un SSD, rien d’inventé pour un disque dur', () => {
	const disks = mapProxmoxDisks([
		{ devpath: '/dev/nvme0n1', model: 'WD SN530', health: 'OK', wearout: 72, type: 'nvme' },
		{ devpath: '/dev/sda', model: 'IronWolf', health: 'PASSED', wearout: 'N/A', type: 'hdd' },
		{ devpath: '/dev/sdb', model: 'Vieux', health: 'FAILED', wearout: 'N/A' },
		{ devpath: '/dev/sdc', health: 'UNKNOWN' }
	]);
	assert.deepEqual(
		disks.map((disk) => [disk.name, disk.health, disk.wear]),
		[
			['nvme0n1', 'ok', 28],
			['sda', 'ok', null],
			['sdb', 'failed', null],
			['sdc', null, null]
		]
	);
	assert.equal(disks[2].reason, 'SMART : failed');
	const alerts = diskAlerts([{ source: 'proxmox', disks }]);
	assert.equal(alerts.length, 1);
	assert.equal(alerts[0].severity, 'critical');
	assert.equal(alerts[0].title, 'Disque sdb de proxmox en défaut');
});

test('Disques Unraid : un emplacement vide n’est pas un disque, un disque désactivé est en défaut', () => {
	const { disks } = mapUnraidStorage({
		array: {
			state: 'STARTED',
			parities: [{ name: 'parity', status: 'DISK_OK', temp: 31 }],
			disks: [
				{ name: 'disk1', status: 'DISK_OK', temp: 0, numErrors: 0 },
				{ name: 'disk2', status: 'DISK_DSBL', temp: 35 },
				{ name: 'disk3', status: 'DISK_NP' },
				{ name: 'disk4', status: 'DISK_OK', numErrors: 3 }
			],
			caches: [{ name: 'cache', status: 'DISK_NEW', temp: 40 }]
		}
	});
	assert.deepEqual(
		disks.map((disk) => [disk.name, disk.health, disk.reason ?? '', disk.temp]),
		[
			['parity', 'ok', '', 31],
			['disk1', 'ok', '', null],
			['disk2', 'failed', 'dsbl', 35],
			['disk4', 'failed', '3 erreurs', null],
			['cache', 'ok', '', 40]
		]
	);
});

test('Disques Synology : état de DSM, température, vie restante seulement si DSM la croit', () => {
	const disks = synologyDisks([
		{ name: 'Drive 1', model: 'HAT5300', overview_status: 'normal', temp: 36 },
		{
			name: 'Cache 1',
			model: 'SNV3410',
			overview_status: 'normal',
			temp: 41,
			remain_life: { trustable: true, value: 94 }
		},
		{
			name: 'Drive 2',
			overview_status: 'failing',
			temp: 39,
			remain_life: { trustable: false, value: 10 }
		}
	]);
	assert.deepEqual(
		disks.map((disk) => [disk.name, disk.health, disk.temp, disk.wear]),
		[
			['Drive 1', 'ok', 36, null],
			['Cache 1', 'ok', 41, 6],
			['Drive 2', 'failed', 39, null]
		]
	);
	assert.equal(disks[2].reason, 'failing');
});
