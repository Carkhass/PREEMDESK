import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diskAlerts, mapProxmoxDisks, proxmoxDiskFill } from '#lib/providers/disks.js';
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

test('remplissage des disques Proxmox : LVM, dossier monté, ZFS, et ce qui ne se relie à rien', () => {
	const G = 1e9;
	const fill = (/** @type {any} */ input) =>
		proxmoxDiskFill(input).map((disk) => [
			disk.name,
			disk.pct === null ? null : Math.round(disk.pct)
		]);
	// Un NVMe d'installeur (amorçage, EFI, groupe « pve » : racine, swap, pool fin) et un SSD en ext4 entier.
	const disks = [
		{
			devpath: '/dev/nvme0n1',
			size: 256 * G,
			used: 'partitions',
			by_id_link: '/dev/disk/by-id/nvme-A'
		},
		{
			devpath: '/dev/nvme0n1p1',
			parent: '/dev/nvme0n1',
			size: 0.001 * G,
			type: 'partition',
			used: 'BIOS boot'
		},
		{
			devpath: '/dev/nvme0n1p2',
			parent: '/dev/nvme0n1',
			size: 1 * G,
			type: 'partition',
			used: 'EFI',
			mounted: 1
		},
		{
			devpath: '/dev/nvme0n1p3',
			parent: '/dev/nvme0n1',
			size: 255 * G,
			type: 'partition',
			used: 'LVM'
		},
		{ devpath: '/dev/sda', size: 160 * G, used: 'partitions' },
		{
			devpath: '/dev/sda1',
			parent: '/dev/sda',
			size: 160 * G,
			type: 'partition',
			used: 'ext4',
			mounted: 1
		}
	];
	const lvm = {
		children: [
			{
				name: 'pve',
				size: 255 * G,
				free: 0,
				children: [{ name: '/dev/nvme0n1p3', size: 255 * G, free: 0 }]
			}
		]
	};
	const thin = [{ vg: 'pve', lv_size: 169 * G, used: 152 * G }];
	const rootfs = { total: 73 * G, used: 11 * G };
	const storages = [
		{ storage: 'local', type: 'dir', total: 73 * G, used: 11 * G },
		{ storage: 'backup-ssd', type: 'dir', total: 156 * G, used: 135 * G },
		{ storage: 'nas', type: 'nfs', shared: 1, total: 20000 * G, used: 15000 * G }
	];
	// 255 alloués, moins 17 libres dans le pool fin et 62 dans la racine, plus 1 d'EFI : 177 sur 256.
	// Le SSD : 135 sur 156 de son stockage, rapporté à sa partition.
	assert.deepEqual(fill({ disks, lvm, thin, storages, rootfs }), [
		['nvme0n1', 69],
		['sda', 87]
	]);
	// Sans stockage qui lui ressemble, le SSD ne se relie à rien : pas de chiffre plutôt qu'un faux.
	assert.deepEqual(fill({ disks, lvm, thin, storages: storages.slice(0, 1), rootfs }), [
		['nvme0n1', 69],
		['sda', null]
	]);
	// Un miroir ZFS nommé par ses liens by-id, et un disque vide.
	const zfsDisks = [
		{ devpath: '/dev/sdb', size: 1000 * G, by_id_link: '/dev/disk/by-id/ata-B' },
		{ devpath: '/dev/sdb1', parent: '/dev/sdb', size: 992 * G, type: 'partition', used: 'ZFS' },
		{
			devpath: '/dev/sdb9',
			parent: '/dev/sdb',
			size: 0.008 * G,
			type: 'partition',
			used: 'ZFS reserved'
		},
		{ devpath: '/dev/sdc', size: 1000 * G, by_id_link: '/dev/disk/by-id/ata-C' },
		{ devpath: '/dev/sdc1', parent: '/dev/sdc', size: 992 * G, type: 'partition', used: 'ZFS' },
		{ devpath: '/dev/sdd', size: 500 * G }
	];
	const tree = {
		name: 'tank',
		children: [{ name: 'mirror-0', children: [{ name: 'ata-B' }, { name: 'ata-C-part1' }] }]
	};
	assert.deepEqual(
		fill({
			disks: zfsDisks,
			zfs: [{ pool: { name: 'tank', size: 990 * G, alloc: 495 * G }, tree }]
		}),
		[
			['sdb', 50],
			['sdc', 50],
			['sdd', 0]
		]
	);
	// Un OSD Ceph : Proxmox l'alloue en entier, son remplissage n'est pas là.
	assert.deepEqual(
		fill({ disks: [{ devpath: '/dev/sde', size: 4000 * G, used: 'LVM', osdid: 3 }] }),
		[['sde', null]]
	);
});
