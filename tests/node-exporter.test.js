import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	NO_RATES,
	mapNodeExporter,
	mapNodeExporterStorage,
	ratesBetween,
	linkRates,
	readCounters,
	readLink,
	readLinks
} from '#lib/providers/node-exporter.js';
import { interfacesOf } from '#lib/widgets/speed/interfaces.js';
import { buildAlerts } from '#lib/providers/alerts.js';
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
	assert.deepEqual(rates, { ...NO_RATES, cores: [75, 75], rx: 2000, tx: 1000 });
	// Le premier relevé n'a rien à comparer : ni charge ni débit, jamais NaN.
	assert.deepEqual(
		ratesBetween(undefined, { at: 0, cpu: readCpuCounters(after), link: readLink(after) }),
		NO_RATES
	);
});

test('Node Exporter : la carte Hyperviseur et la carte Stockage', () => {
	const node = mapNodeExporter(metrics({ idle: 1, user: 1, rx: 0, tx: 0 }), {
		...NO_RATES,
		cores: [40, 60],
		rx: 2048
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

const COUNTERS = (/** @type {number} */ t) => `node_pressure_io_waiting_seconds_total ${t * 0.05}
node_disk_read_bytes_total{device="sda"} ${t * 1000}
node_disk_read_bytes_total{device="dm-0"} ${t * 1000}
node_disk_written_bytes_total{device="nvme0n1"} ${t * 500}
node_disk_written_bytes_total{device="md0"} ${t * 500}
node_rapl_package_joules_total{index="0",path="/sys/class/powercap/intel-rapl:0"} ${t * 30}
`;

test('Node Exporter : attente disque, débit des disques physiques, watts', () => {
	/** @param {number} t */
	const at = (t) => ({ at: t * 1000, cpu: {}, link: null, counters: readCounters(COUNTERS(t)) });
	const rates = ratesBetween(at(10), at(20));
	assert.equal(Math.round(/** @type {number} */ (rates.io)), 5);
	assert.equal(rates.read, 1000);
	assert.equal(rates.written, 500);
	assert.equal(rates.watts, 30);
	// Un compteur qui recule (RAPL reboucle, la machine a redémarré) ne donne rien.
	assert.equal(ratesBetween(at(20), at(30)).watts, 30);
	assert.equal(
		ratesBetween(at(20), { ...at(30), counters: readCounters(COUNTERS(1)) }).watts,
		null
	);

	const node = mapNodeExporter(metrics({ idle: 1, user: 1, rx: 0, tx: 0 }), rates);
	assert.equal(node.metrics.at(-1)?.label, 'attente i/o');
	assert.equal(node.pressure, 'load 0.42 · disques 1.5 Ko/s · 30 W');
});

const HEALTH = `node_filesystem_size_bytes{device="/dev/md0",fstype="ext4",mountpoint="/srv"} 1000
node_filesystem_avail_bytes{device="/dev/md0",fstype="ext4",mountpoint="/srv"} 500
node_filesystem_size_bytes{device="tank/media",fstype="zfs",mountpoint="/tank/media"} 1000
node_filesystem_avail_bytes{device="tank/media",fstype="zfs",mountpoint="/tank/media"} 900
node_filesystem_size_bytes{device="/dev/sdc1",fstype="ext4",mountpoint="/backup"} 1000
node_filesystem_avail_bytes{device="/dev/sdc1",fstype="ext4",mountpoint="/backup"} 900
node_filesystem_readonly{device="/dev/sdc1",fstype="ext4",mountpoint="/backup"} 1
node_md_disks{device="md0",state="active"} 1
node_md_disks{device="md0",state="failed"} 1
node_md_disks_required{device="md0"} 2
node_md_disks{device="md1",state="active"} 2
node_md_disks_required{device="md1"} 2
node_zfs_zpool_state{state="online",zpool="tank"} 0
node_zfs_zpool_state{state="degraded",zpool="tank"} 1
`;

test('Node Exporter : RAID, ZFS et lecture seule sur la carte Stockage, en alertes critiques', () => {
	const storage = mapNodeExporterStorage(HEALTH);
	assert.deepEqual(
		storage.volumes.map((volume) => [volume.name, volume.problem ?? '']),
		[
			['/backup', 'lecture seule'],
			['/srv', 'RAID : 1 disque en panne'],
			['/tank/media', 'pool dégradé']
		]
	);
	assert.equal(storage.note, '3 volumes · md0 en défaut · md1 ok · tank en défaut');
	const alerts = buildAlerts({ volumes: storage.volumes });
	assert.deepEqual(
		alerts.map((alert) => [alert.id, alert.severity]),
		[
			['disk-health:/backup', 'critical'],
			['disk-health:/srv', 'critical'],
			['disk-health:/tank/media', 'critical']
		]
	);
});

test('Node Exporter : le débit de chaque interface, pour le bloc INTERFACES', () => {
	const at = (/** @type {number} */ t) => ({
		at: t * 1000,
		links: readLinks(metrics({ idle: 1, user: 1, rx: t * 1000, tx: t * 100 }))
	});
	assert.deepEqual(linkRates(at(10), at(20)), [{ device: 'eth0', down: 1000, up: 100 }]);
	assert.deepEqual(linkRates(undefined, at(20)), [{ device: 'eth0', down: null, up: null }]);
	assert.deepEqual(interfacesOf({ interfaces: ['atelier:eno1', 'atelier:eno1', '../x', 'pve'] }), [
		'atelier:eno1',
		'pve'
	]);
});
