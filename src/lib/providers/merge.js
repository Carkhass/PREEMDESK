import { t } from '#lib/i18n/t.js';
import { clusterGuests } from './cluster.js';
import { mergeKvms } from './kvm.js';
import { mergePrinters } from './printer3d.js';
import { withItems } from './backups.js';
import { mergeBackupCards } from './backups-ext.js';
import { mergeSync } from './sync.js';
import { mergeAutomations } from './automations.js';
import { mergeOllama } from './ollama.js';

/**
 * Les relevés de plusieurs sources pour une seule carte. Une source injoignable est nommée (`offline`), les
 * autres restent affichées ; toutes injoignables, la carte passe hors ligne.
 * @param {PromiseSettledResult<any>[]} results Un relevé par source, dans l'ordre de `names`.
 * @param {string[]} names
 */
function gather(results, names) {
	const read = results.flatMap((result, i) =>
		result.status === 'fulfilled' && result.value ? [{ name: names[i], data: result.value }] : []
	);
	if (!read.length) {
		const failed = results.find((result) => result.status === 'rejected');
		throw failed?.status === 'rejected' ? failed.reason : new Error(t('aucune source joignable'));
	}
	return {
		read,
		common: {
			source: names.join(' + '),
			hosts: read.map(({ name }) => name),
			offline: names.filter((_, i) => !read.some(({ name }) => name === names[i]))
		}
	};
}

/**
 * Les invités de plusieurs hyperviseurs dans une seule carte : chacun garde son hôte et l'adresse de son
 * interface. Dans un cluster, l'hôte est le nœud qui le porte.
 * @param {PromiseSettledResult<any>[]} results
 * @param {string[]} names
 * @param {{ clusterOf?: (source: string) => import('./cluster.js').Cluster | null }} [context]
 */
export function mergeGuests(results, names, { clusterOf } = {}) {
	const { read, common } = gather(results, names);
	const guests = clusterGuests(
		read.map(({ name, data }) => ({ ...data, source: name, cluster: clusterOf?.(name) }))
	).map(({ guest, read: own, home }) => {
		// Un nœud que la carte ne lit pas : l'invité reste sous la source qui l'a rendu.
		const host = home && names.includes(home) ? home : own.source;
		return { ...guest, host, href: read.find(({ name }) => name === host)?.data.href ?? own.href };
	});
	return {
		...common,
		href: read[0].data.href,
		guests: names.flatMap((name) => guests.filter((guest) => guest.host === name))
	};
}

/**
 * Le stockage de plusieurs machines dans une seule carte : chaque volume et chaque disque garde son hôte, et
 * chaque hôte sa note (`notes`).
 * @param {PromiseSettledResult<any>[]} results
 * @param {string[]} names
 */
export function mergeStorage(results, names) {
	const { read, common } = gather(results, names);
	/** @param {'volumes' | 'disks'} field */
	const all = (field) =>
		read.flatMap(({ name, data }) =>
			(Array.isArray(data[field]) ? data[field] : []).map((/** @type {any} */ item) => ({
				...item,
				host: name
			}))
		);
	return {
		...common,
		notes: Object.fromEntries(read.map(({ name, data }) => [name, data.note ?? ''])),
		volumes: all('volumes'),
		disks: all('disks')
	};
}

/**
 * Extrait un chiffre de température (°C) depuis les mesures d'une carte Hyperviseur.
 * @param {any[]} [metrics]
 * @returns {number | null}
 */
function tempOf(metrics) {
	if (!Array.isArray(metrics)) return null;
	const hit =
		metrics.find(
			(m) =>
				typeof m?.value === 'string' &&
				/°\s*C/i.test(m.value) &&
				/cpu|temp|package/i.test(String(m.label ?? ''))
		) ?? metrics.find((m) => typeof m?.value === 'string' && /°\s*C/i.test(m.value));
	if (!hit) return null;
	const n = Number.parseFloat(String(hit.value).replace(',', '.'));
	return Number.isFinite(n) ? Math.round(n) : null;
}

/**
 * Déduit un badge court de type d'hyperviseur depuis sa fiche `spec`.
 * @param {any} data
 */
function kindOfNode(data) {
	const spec = String(data?.spec ?? '');
	if (/proxmox/i.test(spec)) return 'PVE';
	if (/unraid/i.test(spec)) return 'UNRAID';
	if (/truenas/i.test(spec)) return 'TRUENAS';
	if (/synology|dsm/i.test(spec)) return 'DSM';
	if (/beszel/i.test(spec)) return 'BESZEL';
	if (/incus|lxd/i.test(spec)) return 'INCUS';
	if (/xcp-ng|xen/i.test(spec)) return 'XCP-NG';
	if (data?.top) return 'GLANCES';
	return 'LINUX';
}

/**
 * Extrait les détails rapides (load, disque, réseau) d'un relevé `node` pour le Focus d'une lame rack.
 * @param {any} data
 */
function bladeDetails(data) {
	const metrics = Array.isArray(data?.metrics) ? data.metrics : [];
	const find = (/** @type {RegExp} */ re) =>
		metrics.find((/** @type {any} */ m) => re.test(String(m?.label ?? '')))?.value ?? null;
	const disk =
		Array.isArray(data?.drives) && data.drives.length
			? `${data.drives[0].name} ${data.drives[0].pct ?? '—'} %`
			: find(/root|disque|disk|array|sys/i);
	return {
		temp: tempOf(metrics),
		load: find(/load|charge/i),
		net: find(/net|réseau|network/i),
		disk
	};
}

/**
 * Construit un état de lame rack (`ok` / `warn` / `down`).
 * @param {number} cpu
 * @param {number} ram
 * @param {number | null} temp
 * @param {boolean} online
 * @returns {'ok' | 'warn' | 'down'}
 */
function bladeStatus(cpu, ram, temp, online) {
	if (!online) return 'down';
	if (cpu >= 85 || ram >= 85 || (temp !== null && temp >= 80)) return 'warn';
	return 'ok';
}

/**
 * Réunit plusieurs hyperviseurs (et éventuellement des clusters Proxmox) dans une même vue Rack + Focus.
 * Les nœuds d'un même cluster Proxmox sont dédoublonnés par nom de cluster + nom de nœud et regroupés dans
 * leur socle ; les machines indépendantes et les sources injoignables gardent leur lame. Les sources
 * déclarées volontairement éteintes (`opts.off`) passent en `off` (gris, sans alerte) au lieu de `down`.
 * @param {PromiseSettledResult<any>[]} results
 * @param {string[]} names
 * @param {{ off?: Iterable<string> }} [opts]
 */
export function mergeNodes(results, names, opts) {
	const { read, common } = gather(results, names);
	const offSet = new Set(opts?.off ?? []);
	/** @type {Map<string, any>} */
	const clusterMap = new Map();
	/** @type {Map<string, any>} */
	const bladeById = new Map();

	for (const { name: sourceName, data } of read) {
		const details = bladeDetails(data);
		const kind = kindOfNode(data);
		if (data.cluster?.nodes?.length > 1) {
			const cName = String(data.cluster.name);
			if (!clusterMap.has(cName)) {
				clusterMap.set(cName, {
					name: cName,
					quorate: Boolean(data.cluster.quorate),
					votes: data.cluster.votes,
					expected: data.cluster.expected,
					haTotal: data.cluster.haTotal ?? 0,
					haOk: data.cluster.haOk ?? 0,
					migrations: data.cluster.migrations ?? []
				});
			}
			const localName = String(data.name ?? '').toUpperCase();
			for (const cn of data.cluster.nodes) {
				const isLocal = cn.name === localName;
				const prev = bladeById.get(cn.id);
				const temp = isLocal ? details.temp : (prev?.temp ?? null);
				const cpu = cn.online ? (isLocal ? (data.cpu ?? cn.cpu) : cn.cpu) : 0;
				const ram = cn.online ? (isLocal ? (data.ram ?? cn.ram) : cn.ram) : 0;
				bladeById.set(cn.id, {
					id: cn.id,
					source: isLocal ? sourceName : (prev?.source ?? sourceName),
					name: cn.name,
					kind: 'CLUSTER',
					spec: isLocal ? (data.spec ?? '') : (prev?.spec ?? 'Proxmox VE'),
					status: bladeStatus(cpu, ram, temp, cn.online),
					cpu,
					ram,
					ramDetail: (isLocal ? data.ramDetail : null) ?? cn.ramDetail ?? prev?.ramDetail ?? null,
					temp,
					load: (isLocal ? details.load : null) ?? prev?.load ?? null,
					uptime: (isLocal ? data.uptime : null) ?? cn.uptime ?? prev?.uptime ?? null,
					guests: cn.guests ?? prev?.guests ?? null,
					disk: (isLocal ? details.disk : null) ?? prev?.disk ?? null,
					net: (isLocal ? details.net : null) ?? prev?.net ?? null,
					top: false,
					href: (isLocal ? data.href : null) ?? prev?.href ?? null,
					cluster: cName,
					ha: cn.ha ?? prev?.ha ?? []
				});
			}
		} else {
			const cpu = typeof data.cpu === 'number' ? Math.round(data.cpu) : 0;
			const ram = typeof data.ram === 'number' ? Math.round(data.ram) : 0;
			bladeById.set(sourceName, {
				id: sourceName,
				source: sourceName,
				name: String(data.name ?? sourceName).toUpperCase(),
				kind,
				spec: data.spec ?? '',
				status: bladeStatus(cpu, ram, details.temp, true),
				cpu,
				ram,
				ramDetail: data.ramDetail ?? null,
				temp: details.temp,
				load: details.load,
				uptime: data.uptime ?? null,
				guests: null,
				disk: details.disk,
				net: details.net,
				top: Boolean(data.top),
				href: data.href ?? null,
				cluster: null,
				ha: []
			});
		}
	}

	for (const offName of common.offline) {
		if (!bladeById.has(offName)) {
			const isSwitchedOff = offSet.has(offName);
			bladeById.set(offName, {
				id: offName,
				source: offName,
				name: offName.toUpperCase(),
				kind: '',
				spec: '',
				status: isSwitchedOff ? 'off' : 'down',
				switchedOff: isSwitchedOff,
				cpu: 0,
				ram: 0,
				ramDetail: null,
				temp: null,
				load: null,
				uptime: null,
				guests: null,
				disk: null,
				net: null,
				top: false,
				href: null,
				cluster: null,
				ha: []
			});
		}
	}

	const nodes = [...bladeById.values()];
	const online = nodes.filter((n) => n.status !== 'down' && n.status !== 'off');
	const downCount = nodes.filter((n) => n.status === 'down').length;
	const offCount = nodes.filter((n) => n.status === 'off').length;
	const temps = online.map((n) => n.temp).filter((v) => typeof v === 'number');
	const clusters = [...clusterMap.values()];
	return {
		...common,
		multi: true,
		clusters,
		nodes,
		cpu: online.length ? Math.round(online.reduce((s, n) => s + n.cpu, 0) / online.length) : 0,
		ram: online.length ? Math.round(online.reduce((s, n) => s + n.ram, 0) / online.length) : 0,
		tempMax: temps.length ? Math.max(...temps) : null,
		onlineCount: online.length,
		downCount,
		offCount,
		totalCount: nodes.length,
		quorumLost: clusters.some((c) => !c.quorate)
	};
}

/**
 * Réunit plusieurs imprimantes 3D pour la carte `printer3d`.
 * @param {PromiseSettledResult<any>[]} results
 * @param {string[]} names
 */
export function mergePrintersCard(results, names) {
	if (!results.some((r) => r.status === 'fulfilled' && r.value)) {
		const failed = results.find((r) => r.status === 'rejected');
		throw failed?.status === 'rejected'
			? failed.reason
			: new Error(t('aucune imprimante joignable'));
	}
	const printers = results.flatMap((result, i) => {
		const name = names[i];
		if (result.status === 'fulfilled' && Array.isArray(result.value?.printers)) {
			return result.value.printers;
		}
		return [
			{
				id: name,
				name,
				engine: '3D',
				state: 'idle',
				online: false,
				file: '',
				progress: null,
				layer: null,
				totalLayers: null,
				remainingMin: null,
				nozzle: null,
				nozzleTarget: null,
				bed: null,
				bedTarget: null,
				chamber: null,
				fanPct: null,
				filaments: [],
				error: t('Hors ligne'),
				hasSnapshot: false,
				href: null
			}
		];
	});
	return { ...mergePrinters(printers), source: names.join(' + ') };
}

/**
 * Réunit plusieurs KVM sur IP pour la carte `kvm`.
 * @param {PromiseSettledResult<any>[]} results
 * @param {string[]} names
 */
export function mergeKvmsCard(results, names) {
	if (!results.some((r) => r.status === 'fulfilled' && r.value)) {
		const failed = results.find((r) => r.status === 'rejected');
		throw failed?.status === 'rejected' ? failed.reason : new Error(t('aucun KVM joignable'));
	}
	const kvms = results.flatMap((result, i) => {
		const name = names[i];
		if (result.status === 'fulfilled' && Array.isArray(result.value?.kvms)) {
			return result.value.kvms;
		}
		return [
			{
				id: name,
				name,
				engine: 'KVM',
				online: false,
				atxPower: null,
				atxHdd: null,
				hdmiReady: false,
				resolution: '',
				clients: 0,
				msdConnected: false,
				msdImage: '',
				hasSnapshot: false,
				canControl: false,
				href: null
			}
		];
	});
	return { ...mergeKvms(kvms), source: names.join(' + ') };
}

/**
 * Réunit plusieurs relevés de sauvegarde (Proxmox, PBS, Backrest, Kopia, Borgmatic, Duplicati). Chaque nœud d'un
 * cluster rend ceux de tout le cluster (`joinBackups`) : un invité ne s'y compte qu'une fois.
 * @param {PromiseSettledResult<any>[]} results
 * @param {string[]} names
 * @param {{ clusterOf?: (source: string) => import('./cluster.js').Cluster | null }} [context]
 */
export function mergeBackupsCard(results, names, { clusterOf } = {}) {
	const reads = results.flatMap((r, i) =>
		r.status === 'fulfilled' && r.value
			? [{ source: names[i], cluster: clusterOf?.(names[i]), guests: r.value.items, card: r.value }]
			: []
	);
	const once = clusterGuests(reads);
	const fulfilled = reads.map((read) =>
		read.cluster
			? withItems(
					read.card,
					once.flatMap((one) => (one.read === read ? [one.guest] : []))
				)
			: read.card
	);
	if (!fulfilled.length) {
		const failed = results.find((r) => r.status === 'rejected');
		throw failed?.status === 'rejected'
			? failed.reason
			: new Error(t('aucune sauvegarde joignable'));
	}
	return mergeBackupCards(fulfilled, names.join(' + '));
}

/**
 * Réunit Syncthing et S3 (MinIO / Garage) dans la carte `sync`.
 * @param {PromiseSettledResult<any>[]} results
 * @param {string[]} names
 */
export function mergeSyncCard(results, names) {
	const entries = results.flatMap((result, i) => {
		if (result.status === 'fulfilled' && result.value) {
			return [...(result.value.syncthing ?? []), ...(result.value.s3 ?? [])];
		}
		return [
			{
				kind: 's3',
				engine: 'SYNC',
				source: names[i],
				online: false,
				drivesOnline: 0,
				drivesOffline: 1,
				usedBytes: 0,
				totalBytes: 0,
				bucketsCount: 0,
				buckets: []
			}
		];
	});
	if (!results.some((r) => r.status === 'fulfilled' && r.value)) {
		const failed = results.find((r) => r.status === 'rejected');
		throw failed?.status === 'rejected'
			? failed.reason
			: new Error(t('aucune source sync joignable'));
	}
	return mergeSync(entries, names.join(' + '));
}

/**
 * Réunit GitLab CI, Woodpecker CI et n8n dans la carte `automations`.
 * @param {PromiseSettledResult<any>[]} results
 * @param {string[]} names
 */
export function mergeAutomationsCard(results, names) {
	const runs = results.flatMap((r) => (r.status === 'fulfilled' && r.value ? [r.value] : []));
	if (!runs.length) {
		const failed = results.find((r) => r.status === 'rejected');
		throw failed?.status === 'rejected'
			? failed.reason
			: new Error(t('aucune source automatisation joignable'));
	}
	return mergeAutomations(runs, names.join(' + '));
}

/**
 * Réunit l'assistant LLM et les serveurs Ollama / Open WebUI dans la carte `ai`.
 * @param {PromiseSettledResult<any>[]} results
 * @param {string[]} names
 */
export function mergeAiCard(results, names) {
	const valid = results.flatMap((r) => (r.status === 'fulfilled' && r.value ? [r.value] : []));
	if (!valid.length) {
		const failed = results.find((r) => r.status === 'rejected');
		throw failed?.status === 'rejected'
			? failed.reason
			: new Error(t('aucune source IA joignable'));
	}
	const assistant = valid.find((v) => typeof v.budget === 'number') ?? {};
	const locals = valid.flatMap((v) =>
		v.local ? (Array.isArray(v._locals) ? v._locals : [v.local]) : []
	);
	return {
		...assistant,
		source: names.join(' + '),
		...(locals.length ? { local: mergeOllama(locals) } : {})
	};
}

/**
 * Les cartes qui réunissent plusieurs sources (`merge`, instances.js), et comment.
 * @type {Record<string, (results: PromiseSettledResult<any>[], names: string[], opts?: { off?: Iterable<string>, clusterOf?: (source: string) => import('./cluster.js').Cluster | null }) => any>}
 */
export const MERGERS = {
	node: mergeNodes,
	guests: mergeGuests,
	storage: mergeStorage,
	printer3d: mergePrintersCard,
	kvm: mergeKvmsCard,
	backups: mergeBackupsCard,
	sync: mergeSyncCard,
	automations: mergeAutomationsCard,
	ai: mergeAiCard
};
