import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	mapNodeExporter,
	mapNodeExporterStorage,
	ratesBetween,
	readLink
} from '#lib/providers/node-exporter.js';
import { readCpuCounters } from '#lib/providers/sensors.js';

const GIB = 1024 ** 3;

/** @param {{ idle: number, user: number, rx: number, tx: number }} at */
const metrics = ({ idle, user, rx, tx }) => `# HELP node_cpu_seconds_total x
node_cpu_seconds_total{cpu="0",mode="idle"} ${idle}
node_cpu_seconds_total{cpu="0",mode="user"} ${user}
node_cpu_seconds_total{cpu="1",mode="idle"} ${idle}
node_cpu_seconds_total{cpu="1",mode="user"} ${user}
node_memory_MemTotal_bytes ${16 * GIB}
node_memory_MemAvailable_bytes ${12 * GIB}
node_memory_MemFree_bytes ${8 * GIB}
node_memory_Cached_bytes ${3 * GIB}
node_memory_SwapTotal_bytes ${2 * GIB}
node_memory_SwapFree_bytes ${2 * GIB}
node_boot_time_seconds 1000
node_time_seconds 91000
node_load1 0.42
node_uname_info{domainname="(none)",machine="x86_64",nodename="atelier",release="6.8.0",sysname="Linux",version="#1"} 1
node_os_info{id="debian",name="Debian GNU/Linux",pretty_name="Debian GNU/Linux 12 (bookworm)"} 1
node_network_receive_bytes_total{device="lo"} 999999999
node_network_receive_bytes_total{device="eth0"} ${rx}
node_network_transmit_bytes_total{device="eth0"} ${tx}
node_network_receive_bytes_total{device="veth1a2b"} 50
node_filesystem_size_bytes{device="/dev/sda1",fstype="ext4",mountpoint="/"} ${100 * GIB}
node_filesystem_avail_bytes{device="/dev/sda1",fstype="ext4",mountpoint="/"} ${10 * GIB}
node_filesystem_size_bytes{device="/dev/sda1",fstype="ext4",mountpoint="/var/lib/docker/bind"} ${100 * GIB}
node_filesystem_avail_bytes{device="/dev/sda1",fstype="ext4",mountpoint="/var/lib/docker/bind"} ${10 * GIB}
node_filesystem_size_bytes{device="/dev/sdb1",fstype="xfs",mountpoint="/mnt/data"} ${1000 * GIB}
node_filesystem_avail_bytes{device="/dev/sdb1",fstype="xfs",mountpoint="/mnt/data"} ${600 * GIB}
node_filesystem_size_bytes{device="tmpfs",fstype="tmpfs",mountpoint="/run"} ${GIB}
node_filesystem_avail_bytes{device="tmpfs",fstype="tmpfs",mountpoint="/run"} ${GIB}
`;

test('Node Exporter : charge et débit entre deux relevés, sortie réelle', () => {
	const before = metrics({ idle: 100, user: 100, rx: 1000, tx: 500 });
	const after = metrics({ idle: 105, user: 115, rx: 21000, tx: 10500 });
	assert.deepEqual(readLink(after), { device: 'eth0', rx: 21000, tx: 10500 });
	const rates = ratesBetween(
		{ at: 0, cpu: readCpuCounters(before), link: readLink(before) },
		{ at: 10000, cpu: readCpuCounters(after), link: readLink(after) }
	);
	assert.deepEqual(rates, { cores: [75, 75], rx: 2000, tx: 1000 });
	// Le premier relevé n'a rien à comparer : ni charge ni débit, jamais NaN.
	assert.deepEqual(
		ratesBetween(undefined, { at: 0, cpu: readCpuCounters(after), link: readLink(after) }),
		{ cores: null, rx: null, tx: null }
	);
});

test('Node Exporter : la carte Hyperviseur et la carte Stockage', () => {
	const node = mapNodeExporter(metrics({ idle: 1, user: 1, rx: 0, tx: 0 }), {
		cores: [40, 60],
		rx: 2048,
		tx: null
	});
	assert.equal(node.name, 'ATELIER');
	assert.equal(node.spec, 'Debian GNU/Linux 12 (bookworm) · 2t · 16 Go');
	assert.equal(node.uptime.length > 0, true);
	assert.equal(node.cpu, 50);
	assert.equal(node.ram, 25);
	assert.deepEqual(
		node.ramParts?.map((part) => [part.kind, part.bytes / GIB]),
		[
			['host', 4],
			['cache', 3],
			['free', 8]
		]
	);
	// Sans sonde de température, pas de ligne vide ; le swap libre compte quand même.
	assert.deepEqual(
		node.metrics.map((metric) => metric.label),
		['swap']
	);
	assert.equal(node.pressure, 'load 0.42');

	const storage = mapNodeExporterStorage(metrics({ idle: 1, user: 1, rx: 0, tx: 0 }));
	assert.equal(storage.note, '2 volumes');
	assert.deepEqual(
		storage.volumes.map((volume) => [volume.name, Math.round(volume.pct), volume.alert]),
		[
			['/', 90, true],
			['/mnt/data', 40, false]
		]
	);
});
