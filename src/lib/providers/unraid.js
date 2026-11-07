import { formatBytes, formatRate, formatUptime, ratio } from '#lib/format.js';
import { keptHistory } from './sensors.js';

/**
 * Unraid 7.2 et plus, par son API GraphQL (`/graphql`, clé dans `x-api-key`, rôle Viewer). Une seule
 * requête nourrit les cartes Nœud, Stockage et Invités, dans les formes que Proxmox leur donne déjà.
 * Les tailles de l'array et des disques arrivent en kilo-octets.
 */

const WARN_PERCENT = 85;
const KIB = 1024;

export const UNRAID_QUERY = `{
	info {
		os { hostname uptime }
		cpu { cores threads packages { temp } }
		versions { core { unraid } }
	}
	metrics {
		cpu { percentTotal }
		memory { total percentTotal swapTotal swapUsed }
		network { name rxSec txSec operstate }
	}
	array {
		state
		capacity { kilobytes { free used total } }
		disks { name fsSize fsUsed temp status numErrors }
		parities { name temp status }
		caches { name fsSize fsUsed temp status }
	}
	vms { domains { name state } }
	docker { containers { names state } }
}`;

/** @param {unknown} value */
const number = (value) => {
	const parsed = typeof value === 'string' ? Number(value) : value;
	return typeof parsed === 'number' && Number.isFinite(parsed) ? parsed : null;
};

/** @param {unknown} kib */
const fromKib = (kib) => {
	const value = number(kib);
	return value === null ? null : value * KIB;
};

/** Un disque qui va bien : statut correct et aucune erreur de lecture. @param {any} disk */
const healthy = (disk) => (!disk.status || disk.status === 'DISK_OK') && !number(disk.numErrors);

/**
 * La carte Nœud.
 * @param {any} data Réponse de `UNRAID_QUERY` (`data`).
 * @param {{ cpu: (number | null)[], disk: (number | null)[] }} [history] La dernière heure des températures.
 * @param {number} [now]
 */
export function mapUnraidNode(data, history, now = Date.now()) {
	const { info = {}, metrics = {}, array = {} } = data ?? {};
	const memory = metrics.memory ?? {};
	const total = number(memory.total);
	// `used` compte aussi le cache du noyau : le pourcentage d'Unraid est le bon chiffre.
	const ram = number(memory.percentTotal) ?? 0;
	const swapTotal = number(memory.swapTotal) ?? 0;
	const swap = ratio(number(memory.swapUsed), swapTotal);
	const booted = Date.parse(info.os?.uptime ?? '');
	const cpuTemp = number(info.cpu?.packages?.temp?.[0]);
	const disks = [...(array.disks ?? []), ...(array.parities ?? []), ...(array.caches ?? [])];
	const temps = disks.map((disk) => number(disk.temp)).filter((value) => value !== null);
	const hottest = temps.length ? Math.max(.../** @type {number[]} */ (temps)) : null;
	const link =
		(metrics.network ?? []).find(
			(/** @type {any} */ item) => item.name !== 'lo' && item.operstate === 'up'
		) ?? {};
	const short = { short: true };
	/** @param {string} label @param {number} value @param {(number | null)[] | undefined} points @param {string} color */
	const temperature = (label, value, points, color) => ({
		label,
		value: `${Math.round(value)} °C`,
		pct: value,
		color,
		warn: value >= 70,
		history: points
	});

	return {
		name: String(info.os?.hostname ?? 'unraid').toUpperCase(),
		spec: [
			info.cpu?.cores ? `${info.cpu.cores}c/${info.cpu.threads ?? info.cpu.cores}t` : null,
			formatBytes(total),
			info.versions?.core?.unraid ? `Unraid ${info.versions.core.unraid}` : 'Unraid'
		]
			.filter(Boolean)
			.join(' · '),
		uptime: Number.isNaN(booted) ? '—' : formatUptime((now - booted) / 1000),
		cpu: Math.round(number(metrics.cpu?.percentTotal) ?? 0),
		ram: Math.round(ram),
		metrics: [
			...(cpuTemp === null ? [] : [temperature('cpu temp', cpuTemp, history?.cpu, 'var(--acc)')]),
			...(hottest === null
				? []
				: [temperature('disque le + chaud', hottest, history?.disk, 'var(--color-violet)')]),
			{
				label: 'ram',
				value:
					total === null
						? '—'
						: `${formatBytes((total * ram) / 100, short)} / ${formatBytes(total, short)}`,
				pct: ram,
				color: 'var(--sec)',
				warn: ram >= WARN_PERCENT
			},
			...(swapTotal > 0
				? [
						{
							label: 'swap',
							value: `${formatBytes(number(memory.swapUsed), short)} / ${formatBytes(swapTotal, short)}`,
							pct: swap,
							color: 'var(--acc)',
							warn: swap >= WARN_PERCENT
						}
					]
				: [])
		],
		net: `↓ ${formatRate(number(link.rxSec))} · ↑ ${formatRate(number(link.txSec))}`,
		pressure: `array ${String(array.state ?? '—').toLowerCase()}`
	};
}

/**
 * La carte Stockage : l'array entier, puis chaque disque de données et chaque pool de cache.
 * @param {any} data
 */
export function mapUnraidStorage(data) {
	const array = data?.array ?? {};
	const capacity = array.capacity?.kilobytes ?? {};
	/** @param {string} name @param {number | null} used @param {number | null} total @param {boolean} [ok] @param {number} i */
	const volume = (name, used, total, i, ok = true) => {
		const pct = ratio(used, total);
		const alert = pct >= WARN_PERCENT || !ok;
		return {
			name,
			value: `${formatBytes(used)} / ${formatBytes(total)}`,
			pct,
			alert,
			color: alert ? 'var(--color-warn)' : i % 2 ? 'var(--sec)' : 'var(--acc)'
		};
	};
	const parts = [...(array.disks ?? []), ...(array.caches ?? [])].filter((disk) =>
		number(disk.fsSize)
	);
	const volumes = [
		volume('array', fromKib(capacity.used), fromKib(capacity.total), 0, array.state === 'STARTED'),
		...parts.map((disk, i) =>
			volume(
				String(disk.name ?? '?'),
				fromKib(disk.fsUsed),
				fromKib(disk.fsSize),
				i + 1,
				healthy(disk)
			)
		)
	];
	const parities = array.parities ?? [];
	const parity = parities.length
		? parities.every(healthy)
			? ' · parité ok'
			: ' · parité en défaut'
		: '';
	return {
		note: `${String(array.state ?? '—').toLowerCase()} · ${parts.length} disque${parts.length > 1 ? 's' : ''}${parity}`,
		volumes
	};
}

/**
 * La carte Invités : les VM puis les conteneurs. Unraid ne donne ni CPU ni RAM par invité : ces
 * mesures restent absentes plutôt qu'à zéro.
 * @param {any} data
 * @param {string} href
 */
export function mapUnraidGuests(data, href) {
	const vms = (data?.vms?.domains ?? []).map((/** @type {any} */ vm, /** @type {number} */ i) => ({
		id: `vm${i + 1}`,
		kind: 'VM',
		name: vm.name ?? `vm${i + 1}`,
		status: vm.state === 'RUNNING' ? 'running' : 'stopped',
		cores: null,
		mem: null,
		cpu: null,
		memPct: null,
		netTotal: 0
	}));
	const containers = (data?.docker?.containers ?? []).map(
		(/** @type {any} */ container, /** @type {number} */ i) => ({
			id: `ct${i + 1}`,
			kind: 'Docker',
			name: String(container.names?.[0] ?? `ct${i + 1}`).replace(/^\//, ''),
			status: container.state === 'RUNNING' ? 'running' : 'stopped',
			cores: null,
			mem: null,
			cpu: null,
			memPct: null,
			netTotal: 0
		})
	);
	return { href, guests: [...vms, ...containers] };
}

/**
 * @param {{ url: string, key: string, insecure?: boolean, href?: string, sourceName?: string }} config
 * @param {ReturnType<typeof import('./json.js').jsonClient>} json
 */
export function createUnraid(config, json) {
	const history = keptHistory(`unraid:${config.url}`);
	/** Une requête pour les trois cartes : elles se rafraîchissent presque ensemble. */
	/** @type {{ at: number, value: Promise<any> } | undefined} */
	let hit;
	const load = () => {
		if (hit && Date.now() - hit.at < 3000) return hit.value;
		const value = json(`${config.url}/graphql`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', 'x-api-key': config.key },
			body: JSON.stringify({ query: UNRAID_QUERY }),
			insecure: config.insecure === true,
			label: 'Unraid'
		}).then((answer) => {
			if (answer?.errors?.length && !answer.data) throw new Error('Unraid a refusé la requête');
			return answer.data;
		});
		hit = { at: Date.now(), value };
		value.catch(() => (hit = undefined));
		return value;
	};

	return {
		async node() {
			const data = await load();
			const disks = [...(data?.array?.disks ?? []), ...(data?.array?.parities ?? [])];
			const temps = disks.map((disk) => number(disk.temp)).filter((value) => value !== null);
			const points = history.add(
				Date.now(),
				number(data?.info?.cpu?.packages?.temp?.[0]),
				temps.length ? Math.max(.../** @type {number[]} */ (temps)) : null
			);
			return mapUnraidNode(data, { cpu: points.first, disk: points.second });
		},
		async storage() {
			return mapUnraidStorage(await load());
		},
		async guests() {
			return mapUnraidGuests(await load(), config.href ?? config.url);
		}
	};
}
