const CPU_CHIPS = ['coretemp', 'k10temp', 'zenpower'];
const DISK_CHIPS = ['nvme', 'drivetemp'];
const CPU_LABELS = ['package id 0', 'tctl', 'tdie'];
const HISTORY = 32;

/**
 * Lignes d'une métrique au format texte de Prometheus.
 * @param {string} text
 * @param {string} metric
 * @returns {{ labels: Record<string, string>, value: number }[]}
 */
function readMetric(text, metric) {
	const prefix = `${metric}{`;
	return text
		.split('\n')
		.filter((line) => line.startsWith(prefix))
		.map((line) => {
			const end = line.lastIndexOf('}');
			const labels = Object.fromEntries(
				[...line.slice(prefix.length, end).matchAll(/(\w+)="([^"]*)"/g)].map((m) => [m[1], m[2]])
			);
			return { labels, value: Number(line.slice(end + 1)) };
		})
		.filter(({ value }) => Number.isFinite(value));
}

/**
 * Températures du processeur et du disque, lues dans les sondes `hwmon` de Node Exporter.
 * Une sonde absente vaut `null` : la machine n'en a pas toujours.
 * @param {string} text
 * @returns {{ cpu: number | null, disk: number | null, diskLabel: string }}
 */
export function parseTemperatures(text) {
	/** @type {Record<string, string>} */
	const chips = {};
	for (const { labels } of readMetric(text, 'node_hwmon_chip_names')) {
		chips[labels.chip] = labels.chip_name;
	}
	/** @type {Record<string, string>} */
	const names = {};
	for (const { labels } of readMetric(text, 'node_hwmon_sensor_label')) {
		names[`${labels.chip}/${labels.sensor}`] = labels.label?.toLowerCase();
	}
	const temps = readMetric(text, 'node_hwmon_temp_celsius').map(({ labels, value }) => ({
		chip: chips[labels.chip] ?? labels.chip,
		name: names[`${labels.chip}/${labels.sensor}`],
		value
	}));

	const cpus = temps.filter((t) => CPU_CHIPS.includes(t.chip));
	const disks = temps.filter((t) => DISK_CHIPS.includes(t.chip));
	const hottest = (/** @type {{ value: number }[]} */ list) =>
		list.length ? Math.max(...list.map((t) => t.value)) : null;

	const package_ = cpus.find((t) => CPU_LABELS.includes(t.name));
	return {
		cpu: package_?.value ?? hottest(cpus),
		disk: hottest(disks),
		diskLabel: disks[0]?.chip === 'nvme' ? 'nvme temp' : 'disque temp'
	};
}

/**
 * Lecture des sondes avec un petit historique. Sans réponse, les températures sont simplement
 * absentes : le reste du widget continue de s'afficher.
 * @param {string} url
 * @param {typeof import('./http.server.js').request} request
 */
export function createSensors(url, request) {
	/** @type {(number | null)[]} */
	let cpuHistory = [];
	/** @type {(number | null)[]} */
	let diskHistory = [];

	return async () => {
		const response = await request(url, { timeoutMs: 2000 }).catch(() => null);
		if (response?.status !== 200) return null;
		const { cpu, disk, diskLabel } = parseTemperatures(response.body);
		cpuHistory = [...cpuHistory, cpu].slice(-HISTORY);
		diskHistory = [...diskHistory, disk].slice(-HISTORY);
		return { cpu, disk, diskLabel, cpuHistory, diskHistory };
	};
}
