import { t } from '#lib/i18n/t.js';

const CPU_CHIPS = ['coretemp', 'k10temp', 'zenpower'];
const DISK_CHIPS = ['nvme', 'drivetemp'];
const CPU_LABELS = ['package id 0', 'tctl', 'tdie'];
/** Une heure de relevés, une case par minute : la même échelle que la RAM et le swap de Proxmox. */
const HISTORY_MINUTES = 60;
const MINUTE_MS = 60000;

/**
 * Lignes d'une métrique au format texte de Prometheus.
 * @param {string} text
 * @param {string} metric
 * @returns {{ labels: Record<string, string>, value: number }[]}
 */
export function readMetric(text, metric) {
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
		diskLabel: disks[0]?.chip === 'nvme' ? 'nvme temp' : t('disque temp')
	};
}

/**
 * Les compteurs de temps de chaque cœur : ce qu'il a passé à attendre (`idle`, `iowait`) et en tout.
 * @param {string} text
 * @returns {Record<string, { idle: number, total: number }>}
 */
export function readCpuCounters(text) {
	/** @type {Record<string, { idle: number, total: number }>} */
	const cores = {};
	for (const { labels, value } of readMetric(text, 'node_cpu_seconds_total')) {
		const core = (cores[labels.cpu] ??= { idle: 0, total: 0 });
		core.total += value;
		if (labels.mode === 'idle' || labels.mode === 'iowait') core.idle += value;
	}
	return cores;
}

/**
 * La charge de chaque cœur entre deux relevés, en %, dans l'ordre des cœurs ; `null` sans relevé
 * précédent ou si les compteurs n'ont pas bougé.
 * @param {Record<string, { idle: number, total: number }> | undefined} before
 * @param {Record<string, { idle: number, total: number }>} after
 * @returns {number[] | null}
 */
export function coreLoads(before, after) {
	if (!before) return null;
	const ids = Object.keys(after).sort((a, b) => Number(a) - Number(b));
	const loads = ids.map((id) => {
		const spent = after[id].total - (before[id]?.total ?? NaN);
		const idle = after[id].idle - (before[id]?.idle ?? NaN);
		return spent > 0 ? Math.min(100, Math.max(0, (1 - idle / spent) * 100)) : NaN;
	});
	return loads.length && loads.every(Number.isFinite) ? loads : null;
}

/**
 * Le cache du noyau, en octets : ce que `free` range sous « buff/cache ».
 * @param {string} text
 */
export function parseKernelCache(text) {
	const names = [
		'node_memory_Cached_bytes',
		'node_memory_Buffers_bytes',
		'node_memory_SReclaimable_bytes'
	];
	const values = text
		.split('\n')
		.filter((line) => names.some((name) => line.startsWith(`${name} `)))
		.map((line) => Number(line.split(' ')[1]))
		.filter(Number.isFinite);
	return values.length ? values.reduce((a, b) => a + b, 0) : null;
}

/** @returns {any} */
function sensorHolder() {
	return globalThis;
}

/**
 * Historique par adresse de sondes, sur `globalThis` : il survit à un enregistrement de la config,
 * qui reconstruit les sources, et au rechargement à chaud de Vite.
 * @type {Map<string, ReturnType<typeof createMinuteHistory>>}
 */
const histories = (sensorHolder().__preemdeskSensorHistory ??= new Map());
/**
 * Les compteurs du dernier relevé de chaque adresse, et la charge qu'ils ont donnée : deux relevés
 * trop proches (deux cartes à la fois) gardent la charge d'avant.
 * @type {Map<string, { at: number, counters: ReturnType<typeof readCpuCounters>, cores: number[] | null }>}
 */
const lastCounters = (sensorHolder().__preemdeskCpuCounters ??= new Map());
const MIN_RATE_MS = 1000;

/**
 * L'historique d'une heure attaché à une adresse, gardé d'une révision de la config à l'autre.
 * @param {string} key
 */
export function keptHistory(key) {
	let history = histories.get(key);
	if (!history) {
		history = createMinuteHistory(HISTORY_MINUTES);
		histories.set(key, history);
	}
	return history;
}

/**
 * Lecture des sondes avec l'historique de la dernière heure. Sans réponse, les températures sont
 * simplement absentes : le reste du widget continue de s'afficher.
 * @param {string} url
 * @param {typeof import('./http.server.js').request} request
 */
export function createSensors(url, request) {
	const kept = keptHistory(url);

	return async () => {
		const response = await request(url, { timeoutMs: 2000 }).catch(() => null);
		if (response?.status !== 200) return null;
		const { cpu, disk, diskLabel } = parseTemperatures(response.body);
		const now = Date.now();
		const { first, second } = kept.add(now, cpu, disk);
		const counters = readCpuCounters(response.body);
		const last = lastCounters.get(url);
		let cores = last?.cores ?? null;
		if (!last || now - last.at >= MIN_RATE_MS) {
			cores = coreLoads(last?.counters, counters);
			lastCounters.set(url, { at: now, counters, cores });
		}
		return {
			cpu,
			disk,
			diskLabel,
			cpuHistory: first,
			diskHistory: second,
			cores,
			cache: parseKernelCache(response.body)
		};
	};
}

/**
 * La dernière heure de plusieurs mesures, une case par minute, quel que soit le rythme des relevés : un
 * relevé remplace celui de sa minute, une minute sans relevé reste vide (`null`).
 * @param {number} minutes
 */
export function createMinuteHistory(minutes) {
	/** @type {Map<number, Record<string, number | null>>} */
	const slots = new Map();

	/**
	 * Autant de séries que de noms : une par disque, par exemple. Un nom absent d'une minute y reste vide.
	 * @param {number} now
	 * @param {Record<string, number | null>} values
	 * @returns {Record<string, (number | null)[]>}
	 */
	function record(now, values) {
		const minute = Math.floor(now / MINUTE_MS);
		slots.set(minute, values);
		for (const key of slots.keys()) if (key <= minute - minutes) slots.delete(key);
		const range = Array.from({ length: minutes }, (_, i) => minute - minutes + 1 + i);
		const names = new Set([...slots.values()].flatMap((slot) => Object.keys(slot)));
		return Object.fromEntries(
			[...names].map((name) => [name, range.map((key) => slots.get(key)?.[name] ?? null)])
		);
	}

	return {
		record,
		/**
		 * @param {number} now
		 * @param {number | null} first
		 * @param {number | null} second
		 */
		add(now, first, second) {
			const series = record(now, { first, second });
			return { first: series.first, second: series.second };
		}
	};
}
