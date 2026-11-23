import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	isWarmup,
	linkRate,
	mapGlancesNode,
	mapGlancesStorage,
	mapTop,
	parseUptime,
	readTemperatures
} from '#lib/providers/glances.js';

const GIB = 1024 ** 3;
/** Une machine telle que l'API v4 de Glances la décrit (champs de sa documentation). */
const V4 = {
	system: {
		hostname: 'atelier',
		os_name: 'Linux',
		linux_distro: 'Ubuntu 24.04',
		platform: '64bit'
	},
	cpu: { total: 6.0, iowait: 0.4, idle: 93.4 },
	percpu: [
		{ cpu_number: 0, total: 74.0 },
		{ cpu_number: 1, total: 10.0 }
	],
	core: { log: 2, phys: 1 },
	mem: {
		total: 16 * GIB,
		available: 12 * GIB,
		free: 8 * GIB,
		cached: 3 * GIB,
		buffers: 0,
		percent: 25
	},
	memswap: { total: 2 * GIB, used: GIB, percent: 50 },
	load: { min1: 0.83251953125, min5: 1.1, min15: 0.9 },
	uptime: '1 day, 7:49:45',
	network: [
		{ interface_name: 'lo', bytes_recv_rate_per_sec: 999, bytes_sent_rate_per_sec: 999 },
		{ interface_name: 'eno1', bytes_recv_rate_per_sec: 2000, bytes_sent_rate_per_sec: 500 }
	],
	// Les partitions et LVM répètent les octets de leur disque : seul nvme0n1 compte.
	diskio: [
		{ disk_name: 'nvme0n1', read_bytes_rate_per_sec: 1000, write_bytes_rate_per_sec: 500 },
		{ disk_name: 'nvme0n1p2', read_bytes_rate_per_sec: 1000, write_bytes_rate_per_sec: 500 },
		{ disk_name: 'sda1', read_bytes_rate_per_sec: 9, write_bytes_rate_per_sec: 9 },
		{ disk_name: 'dm-0', read_bytes_rate_per_sec: 1000, write_bytes_rate_per_sec: 500 }
	],
	sensors: [
		{ label: 'Package id 0', type: 'temperature_core', unit: 'C', value: 55 },
		{ label: 'Composite', type: 'temperature_core', unit: 'C', value: 41 },
		{ label: 'fan1', type: 'fan_speed', unit: 'R', value: 1200 }
	],
	fs: [
		{
			device_name: '/dev/sda1',
			fs_type: 'ext4',
			mnt_point: '/',
			size: 100 * GIB,
			used: 90 * GIB,
			percent: 90,
			options: 'rw,relatime'
		},
		{
			device_name: '/dev/sda1',
			fs_type: 'ext4',
			mnt_point: '/var/lib/docker',
			size: 100 * GIB,
			used: 90 * GIB,
			percent: 90
		},
		{
			device_name: '/dev/md0',
			fs_type: 'ext4',
			mnt_point: '/srv',
			size: 10 * GIB,
			used: GIB,
			percent: 10,
			options: 'rw'
		},
		{ device_name: 'tmpfs', fs_type: 'tmpfs', mnt_point: '/run', size: GIB, used: 0, percent: 0 }
	],
	raid: { md0: { status: 'active', type: 'raid1', used: 1, available: 2 } }
};

test('Glances v4 : la carte Hyperviseur', () => {
	const node = mapGlancesNode(V4);
	assert.equal(node.name, 'ATELIER');
	assert.equal(node.spec, 'Ubuntu 24.04 · 2t · 16 Go');
	// La moyenne des cœurs (74 et 10), pas le `cpu.total` de Glances, parfois à 0.
	assert.equal(node.cpu, 42);
	assert.equal(node.ram, 25);
	assert.deepEqual(node.cores, [74, 10]);
	assert.deepEqual(
		node.metrics.map((metric) => metric.label),
		['cpu temp', 'disque temp', 'swap', 'attente i/o']
	);
	assert.equal(node.metrics[0].value, '55 °C');
	assert.equal(node.metrics[1].value, '41 °C');
	assert.equal(node.pressure, 'load 0.83 · disques 1.5 Ko/s');
	assert.equal(node.net, '↓ 2.0 Ko/s · ↑ 500 o/s');
	assert.equal(node.top, true);
	// Utilisé 4 Go, libre 8 Go sur 16 : le cache est le reste, 4 Go.
	assert.deepEqual(
		node.ramParts?.map((part) => part.bytes / GIB),
		[4, 4, 8]
	);
	assert.equal(parseUptime(V4.uptime), 86400 + 7 * 3600 + 49 * 60 + 45);
	assert.equal(parseUptime('0:05:00'), 300);
});

test('Glances : la carte Stockage, RAID dégradé en alerte', () => {
	const storage = mapGlancesStorage(V4);
	assert.deepEqual(
		storage.volumes.map((volume) => [volume.name, volume.problem ?? '', volume.alert]),
		[
			['/', '', true],
			['/srv', 'RAID dégradé', true]
		]
	);
	assert.equal(storage.note, '2 volumes · md0 en défaut');
});

test('Glances v3 : débit en octets depuis le dernier relevé ; TOP trié', () => {
	assert.deepEqual(linkRate({ interface_name: 'eth0', rx: 4000, tx: 1000, time_since_update: 2 }), {
		down: 2000,
		up: 500
	});
	assert.deepEqual(readTemperatures([]), { cpu: null, disk: null });
	const processes = [
		{
			pid: 1,
			name: 'idle',
			cpu_percent: 0.1,
			memory_percent: 0.1,
			username: 'root',
			memory_info: [1000]
		},
		{
			pid: 2,
			name: 'plex',
			cpu_percent: 40,
			memory_percent: 5,
			username: 'plex',
			memory_info: { rss: 2000 }
		},
		{ pid: 3, name: 'java', cpu_percent: 5, memory_percent: 30, username: 'mc' },
		{
			pid: 4,
			name: 'kvm',
			cpu_percent: 1,
			memory_percent: 2,
			username: 'root',
			cmdline: ['/usr/bin/kvm', '-id', '100', '-name', 'vm']
		}
	];
	assert.deepEqual(
		mapTop(processes).map((row) => row.name),
		['plex', 'java', 'kvm · VM 100', 'idle']
	);
	assert.deepEqual(
		mapTop(processes, 'mem').map((row) => row.name),
		['java', 'plex', 'kvm · VM 100', 'idle']
	);
	assert.equal(mapTop(processes)[3].rss, 1000);
});

test('Glances : la première réponse fausse après un silence est reconnue', () => {
	assert.equal(isWarmup([{ total: 100 }, { total: 100 }]), true);
	// Un cœur à 99,5 : la même réponse fausse, qui passait avant (le pic à 100 % de la carte Ressources).
	assert.equal(isWarmup([{ total: 100 }, { total: 99.5 }]), true);
	assert.equal(isWarmup([{ total: 22 }, { total: 9 }]), false);
	assert.equal(isWarmup([{ total: 100 }]), false);
});
