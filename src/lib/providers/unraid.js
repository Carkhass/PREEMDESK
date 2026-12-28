import { formatBytes, formatRate, formatShare, formatUptime, ratio } from '#lib/format.js';
import { openAddress } from '#lib/config/open-address.js';
import { t } from '#lib/i18n/t.js';
import { keptHistory } from './sensors.js';

/**
 * Unraid 7.2 et plus, par son API GraphQL (`/graphql`, clé dans `x-api-key`, rôle Viewer). Une seule
 * requête nourrit les cartes Nœud, Stockage et Invités, dans les formes que Proxmox leur donne déjà.
 * Les tailles de l'array et des disques arrivent en kilo-octets.
 */

const WARN_PERCENT = 85;
const KIB = 1024;
/** Un disque dur souffre au-delà de 50 °C ; un SSD ou un NVMe du cache supporte plus. */
const DISK_WARN_C = 50;
const CACHE_WARN_C = 65;

export const UNRAID_QUERY = `{
	info {
		os { hostname uptime }
		cpu { cores threads packages { temp } }
		versions { core { unraid } }
	}
	metrics {
		cpu { percentTotal cpus { percentTotal } }
		memory { total used free buffcache percentTotal swapTotal swapUsed }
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

/**
 * La même requête sans la charge de chaque cœur ni le cache (`cpus`, `used`, `free`, `buffcache`),
 * vérifiés sur Unraid 7.4 : une version qui ne les connaîtrait pas refuse toute la requête (HTTP 400).
 */
export const UNRAID_BASIC_QUERY = UNRAID_QUERY.replace(' cpus { percentTotal }', '').replace(
	' used free buffcache',
	''
);

/** Ce que Preemdesk relève en fond pour garder l'historique de la carte Ressources. */
export const UNRAID_SAMPLE_QUERY = `{ metrics { cpu { percentTotal cpus { percentTotal } } memory { percentTotal } } }`;

/** @param {unknown} value */
const number = (value) => {
	const parsed = typeof value === 'string' ? Number(value) : value;
	return typeof parsed === 'number' && Number.isFinite(parsed) ? parsed : null;
};

/** La charge de chaque cœur, en %, ou `null`. @param {any} cpu `metrics.cpu` */
const unraidCores = (cpu) =>
	cpu?.cpus?.length
		? cpu.cpus.map((/** @type {any} */ core) => number(core.percentTotal) ?? 0)
		: null;

/** @param {unknown} kib */
const fromKib = (kib) => {
	const value = number(kib);
	return value === null ? null : value * KIB;
};

/** Un disque qui va bien : statut correct et aucune erreur de lecture. @param {any} disk */
const healthy = (disk) => (!disk.status || disk.status === 'DISK_OK') && !number(disk.numErrors);

/** Couleurs des courbes de disques, dans l'ordre. */
const DISK_COLORS = ['var(--color-violet)', 'var(--color-pink)', 'var(--sec)', 'var(--acc)'];

/**
 * Les disques et leur température : parité, données, puis cache. `null` : à l'arrêt ou sans sonde.
 * @param {any} array
 * @returns {{ name: string, temp: number | null, limit: number }[]}
 */
function diskTemperatures(array) {
	return [
		...(array?.parities ?? []).map((/** @type {any} */ disk) => [disk, DISK_WARN_C]),
		...(array?.disks ?? []).map((/** @type {any} */ disk) => [disk, DISK_WARN_C]),
		...(array?.caches ?? []).map((/** @type {any} */ disk) => [disk, CACHE_WARN_C])
	].map(([disk, limit]) => {
		const temp = number(disk.temp) || null;
		return { name: String(disk.name ?? '?'), temp: temp === null ? null : Math.round(temp), limit };
	});
}

/**
 * Qui occupe la RAM : Unraid ne la donne pas par invité, seulement le système, le cache et le libre.
 * @param {any} memory `metrics.memory`
 */
function unraidRamParts(memory) {
	const total = number(memory.total);
	const free = number(memory.free);
	const cache = number(memory.buffcache);
	if (!total || free === null || cache === null) return null;
	return [
		{ name: t('système'), bytes: Math.max(0, total - free - cache), kind: 'host' },
		{ name: t('cache du noyau'), bytes: cache, kind: 'cache' },
		{ name: t('libre'), bytes: free, kind: 'free' }
	];
}

/**
 * La carte Hyperviseur. La RAM est dans son anneau, avec ses gigaoctets ; chaque disque a sa courbe de
 * température.
 * @param {any} data Réponse de `UNRAID_QUERY` (`data`).
 * @param {{ cpu?: (number | null)[], disks?: Record<string, (number | null)[]> }} [history] La dernière
 *   heure des températures.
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
	const link =
		(metrics.network ?? []).find(
			(/** @type {any} */ item) => item.name !== 'lo' && item.operstate === 'up'
		) ?? {};
	const short = { short: true };

	return {
		name: String(info.os?.hostname ?? 'unraid').toUpperCase(),
		spec: [
			info.versions?.core?.unraid ? `Unraid ${info.versions.core.unraid}` : 'Unraid',
			info.cpu?.cores ? `${info.cpu.cores}c/${info.cpu.threads ?? info.cpu.cores}t` : null,
			formatBytes(total)
		]
			.filter(Boolean)
			.join(' · '),
		uptime: Number.isNaN(booted) ? '—' : formatUptime((now - booted) / 1000),
		cpu: Math.round(number(metrics.cpu?.percentTotal) ?? 0),
		ram: Math.round(ram),
		ramDetail: total === null ? null : formatShare((total * ram) / 100, total),
		cores: unraidCores(metrics.cpu),
		ramParts: unraidRamParts(memory),
		metrics: [
			...(cpuTemp === null
				? []
				: [
						{
							label: 'cpu temp',
							value: `${Math.round(cpuTemp)} °C`,
							pct: cpuTemp,
							color: 'var(--acc)',
							warn: cpuTemp >= 70,
							temp: true,
							history: history?.cpu
						}
					]),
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
		// Une mesure par disque, dans la forme des autres : la carte les montre toutes, ou le plus chaud.
		disks: diskTemperatures(array).map((disk, i) => ({
			label: disk.name,
			value: disk.temp === null ? t('au repos') : `${disk.temp} °C`,
			pct: disk.temp ?? 0,
			color: DISK_COLORS[i % DISK_COLORS.length],
			warn: disk.temp !== null && disk.temp >= disk.limit,
			temp: disk.temp,
			history: history?.disks?.[disk.name]
		})),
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
	const parts = [
		...(array.disks ?? []).map((/** @type {any} */ disk) => ({ disk, member: true })),
		...(array.caches ?? []).map((/** @type {any} */ disk) => ({ disk, member: false }))
	].filter(({ disk }) => number(disk.fsSize));
	const volumes = [
		volume('array', fromKib(capacity.used), fromKib(capacity.total), 0, array.state === 'STARTED'),
		...parts.map(({ disk, member }, i) => ({
			...volume(
				String(disk.name ?? '?'),
				fromKib(disk.fsUsed),
				fromKib(disk.fsSize),
				i + 1,
				healthy(disk)
			),
			// Un disque de l'array se remplit exprès, l'un après l'autre : seul le seuil critique compte.
			...(member ? { member: true } : {})
		}))
	];
	const parities = array.parities ?? [];
	/** @type {import('./disks.js').Disk[]} */
	const disks = [...parities, ...(array.disks ?? []), ...(array.caches ?? [])]
		// Un emplacement vide n'est pas un disque.
		.filter((/** @type {any} */ disk) => disk.status !== 'DISK_NP')
		.map((/** @type {any} */ disk) => {
			const errors = number(disk.numErrors) ?? 0;
			const status = String(disk.status ?? '').replace(/^DISK_/, '');
			// Neuf (NEW) ou sans statut : rien à redire ; désactivé, invalide, manquant, mauvais : en défaut.
			const bad = errors > 0 || /DSBL|INVALID|WRONG|MISSING/.test(status);
			return {
				name: String(disk.name ?? '?'),
				model: '',
				health: bad ? 'failed' : 'ok',
				...(bad
					? {
							reason: errors
								? t({ one: '{n} erreur', other: '{n} erreurs' }, { n: errors })
								: status.toLowerCase().replace(/_/g, ' ')
						}
					: {}),
				temp: number(disk.temp) || null,
				wear: null
			};
		});
	const parity = parities.length
		? parities.every(healthy)
			? ` · ${t('parité ok')}`
			: ` · ${t('parité en défaut')}`
		: '';
	return {
		note: `${String(array.state ?? '—').toLowerCase()} · ${t({ one: '{n} disque', other: '{n} disques' }, { n: parts.length })}${parity}`,
		volumes,
		disks
	};
}

/**
 * La carte Invités : les VM puis les conteneurs. Unraid ne donne ni CPU ni RAM par invité : ces
 * mesures restent absentes plutôt qu'à zéro.
 * @param {any} data
 * @param {string | null} href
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
	const history = keptHistory(`unraid-disks:${config.url}`);
	/** Une requête pour les trois cartes : elles se rafraîchissent presque ensemble. */
	/** @type {{ at: number, value: Promise<any> } | undefined} */
	let hit;
	/** Unraid a refusé la requête complète : la version simple, sans vues par cœur ni cache. */
	let basic = false;
	/** @param {string} query */
	const ask = (query) =>
		json(`${config.url}/graphql`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', 'x-api-key': config.key },
			body: JSON.stringify({ query }),
			insecure: config.insecure === true,
			label: 'Unraid'
		});
	const load = () => {
		if (hit && Date.now() - hit.at < 3000) return hit.value;
		const value = (
			basic
				? ask(UNRAID_BASIC_QUERY)
				: ask(UNRAID_QUERY).catch((error) => {
						if (!String(error?.message).includes('HTTP 400')) throw error;
						basic = true;
						return ask(UNRAID_BASIC_QUERY);
					})
		).then((answer) => {
			if (answer?.errors?.length && !answer.data) throw new Error(t('Unraid a refusé la requête'));
			return answer.data;
		});
		hit = { at: Date.now(), value };
		value.catch(() => (hit = undefined));
		return value;
	};

	return {
		/**
		 * Le relevé de fond de la carte Ressources : CPU et RAM seulement, sans rien de ce que la grande
		 * requête lit des disques, et les cœurs des crêtes. Unraid ne donne pas de pression i/o.
		 * @returns {Promise<{ cpu: number | null, ram: number | null, cores: number[] | null }>}
		 */
		async sample() {
			const answer = await json(`${config.url}/graphql`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json', 'x-api-key': config.key },
				body: JSON.stringify({ query: UNRAID_SAMPLE_QUERY }),
				insecure: config.insecure === true,
				label: 'Unraid'
			});
			const metrics = answer?.data?.metrics;
			if (!metrics) throw new Error(t('Unraid a refusé la requête'));
			return {
				cpu: number(metrics.cpu?.percentTotal),
				ram: number(metrics.memory?.percentTotal),
				cores: unraidCores(metrics.cpu)
			};
		},
		/** Le nom de la machine et sa description, pour la carte Ressources. */
		async about() {
			const node = mapUnraidNode(await load());
			return { name: node.name, note: node.spec };
		},
		async node() {
			const data = await load();
			const disks = diskTemperatures(data?.array);
			const series = history.record(Date.now(), {
				cpu: number(data?.info?.cpu?.packages?.temp?.[0]),
				...Object.fromEntries(disks.map((disk) => [`disk:${disk.name}`, disk.temp]))
			});
			return mapUnraidNode(data, {
				cpu: series.cpu,
				disks: Object.fromEntries(disks.map((disk) => [disk.name, series[`disk:${disk.name}`]]))
			});
		},
		async storage() {
			return mapUnraidStorage(await load());
		},
		async guests() {
			return mapUnraidGuests(await load(), openAddress(config));
		}
	};
}
