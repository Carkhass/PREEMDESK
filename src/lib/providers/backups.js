import { t } from '#lib/i18n/t.js';
/**
 * Les sauvegardes : celles qu'un nœud Proxmox a faites (journaux de ses tâches vzdump, quel que soit le
 * stockage, Proxmox Backup Server compris), ou les instantanés d'un Proxmox Backup Server, lus chez lui.
 *
 * Une sauvegarde : `{ id, kind, name, at, size, verify, error }`, `at` en millisecondes, `kind` valant `vm`,
 * `ct` ou `host`, `verify` l'état de sa dernière vérification (`ok`, `failed`, ou rien), `error` la raison
 * d'une sauvegarde manquée. La carte en garde la dernière par machine.
 */

/** Une sauvegarde plus vieille que ça est en retard : une semaine, et un jour de marge. */
export const DEFAULT_BACKUP_DAYS = 8;
const DAY_MS = 86_400_000;

/**
 * @typedef {{ id: string, kind: string, name?: string, at: number, size: number | null, verify?: string, error?: string }} Snapshot
 * @typedef {{ id: string, kind: string, name: string, node?: string }} Guest
 * @typedef {{ ageMs: number, ok: boolean, status: string } | null} Task
 * @typedef {{
 *   id: string, kind: string, name: string, state: 'failed' | 'late' | 'ok' | 'none',
 *   ageMs: number | null, size: number | null, count: number, reason?: string, node?: string
 * }} BackupItem
 */

const RANK = { failed: 0, late: 1, ok: 2, none: 3 };
/** @param {BackupItem} a @param {BackupItem} b */
const byUrgency = (a, b) =>
	RANK[a.state] - RANK[b.state] || (b.ageMs ?? 0) - (a.ageMs ?? 0) || a.name.localeCompare(b.name);

/** Une carte et ses comptes, pour ces machines. @template C @param {C} card @param {BackupItem[]} items */
export const withItems = (card, items) => ({
	...card,
	total: items.filter((item) => item.state !== 'none').length,
	failed: items.filter((item) => item.state === 'failed').length,
	late: items.filter((item) => item.state === 'late').length,
	items: [...items].sort(byUrgency)
});

/**
 * La dernière sauvegarde de chaque machine, en retard ou en échec d'abord, les plus vieilles en tête.
 * Les machines connues sans aucune sauvegarde viennent en dernier, sans alerte : on ne sauvegarde pas tout.
 * @param {Snapshot[]} snapshots
 * @param {{ guests?: Guest[], task?: Task, store?: { used: number, total: number } | null, maxDays?: number, now?: number }} [context]
 */
export function mapBackups(snapshots, context = {}) {
	const { guests = [], task = null, store = null, maxDays = DEFAULT_BACKUP_DAYS } = context;
	const now = context.now ?? Date.now();
	const known = new Map(guests.map((guest) => [`${guest.kind}/${guest.id}`, guest]));
	/** @type {Map<string, { last: Snapshot, count: number }>} */
	const groups = new Map();
	for (const snapshot of snapshots) {
		if (!Number.isFinite(snapshot.at)) continue;
		const key = `${snapshot.kind}/${snapshot.id}`;
		const group = groups.get(key);
		if (!group) groups.set(key, { last: snapshot, count: 1 });
		else {
			group.count += 1;
			if (snapshot.at > group.last.at) group.last = snapshot;
		}
	}
	/** @type {BackupItem[]} */
	const items = [...groups].map(([key, { last, count }]) => {
		const ageMs = Math.max(0, now - last.at);
		const failed = !!last.error || last.verify === 'failed';
		const late = ageMs > maxDays * DAY_MS;
		return {
			id: last.id,
			kind: last.kind,
			name: known.get(key)?.name || last.name || `${last.kind} ${last.id}`,
			state: failed ? 'failed' : late ? 'late' : 'ok',
			ageMs,
			size: last.size,
			count,
			...(failed ? { reason: last.error ?? t('vérification échouée') } : {}),
			...(known.get(key)?.node && { node: known.get(key)?.node })
		};
	});
	for (const guest of guests) {
		if (groups.has(`${guest.kind}/${guest.id}`)) continue;
		items.push({ ...guest, state: 'none', ageMs: null, size: null, count: 0 });
	}
	return withItems({ maxDays, task, store }, items);
}

/**
 * Dans un cluster, un nœud ne connaît que ses propres tâches : la dernière sauvegarde d'un invité est la plus
 * récente de tous ses nœuds déclarés. Sans aucune, il reste sans sauvegarde, et dit quels nœuds n'ont pas répondu.
 * @param {ReturnType<typeof mapBackups>} card Celle de la source lue : sa place et sa dernière tâche restent.
 * @param {{ items: BackupItem[] }[]} others Celles des autres nœuds du cluster.
 * @param {string[]} missing Les nœuds qui n'ont pas répondu.
 */
export function joinBackups(card, others, missing = []) {
	/** @type {Map<string, BackupItem>} */
	const latest = new Map();
	for (const item of [card, ...others].flatMap(({ items }) => items)) {
		const kept = latest.get(item.id);
		const newer = !kept || (item.ageMs ?? Infinity) < (kept.ageMs ?? Infinity);
		latest.set(item.id, {
			...(newer ? item : kept),
			count: (kept?.count ?? 0) + item.count
		});
	}
	const reason = missing.length && t('sans réponse : {names}', { names: missing.join(', ') });
	return withItems(
		card,
		[...latest.values()].map((item) =>
			reason && item.state === 'none' ? { ...item, reason } : item
		)
	);
}

/**
 * La dernière tâche de sauvegarde terminée. Proxmox écrit « OK », « WARNINGS: 1 », ou l'erreur.
 * @param {any[]} tasks `/nodes/{n}/tasks`
 * @param {number} now
 * @returns {Task}
 */
export function lastTask(tasks, now = Date.now()) {
	const done = (Array.isArray(tasks) ? tasks : []).filter(
		(task) => task?.endtime && typeof task.status === 'string'
	);
	if (!done.length) return null;
	const last = done.reduce((a, b) => (b.endtime > a.endtime ? b : a));
	return {
		ageMs: Math.max(0, now - last.endtime * 1000),
		ok: last.status === 'OK' || last.status.startsWith('WARNINGS'),
		status: last.status
	};
}

const UNITS = /** @type {Record<string, number>} */ ({
	B: 0,
	KB: 1,
	MB: 2,
	GB: 3,
	TB: 4,
	KIB: 1,
	MIB: 2,
	GIB: 3,
	TIB: 4
});

/**
 * Le journal d'une tâche vzdump (`/nodes/{n}/tasks/{upid}/log`) : chaque invité qu'elle a sauvegardé ou
 * manqué, et le stockage visé. Un jeton en lecture seule (PVEAuditor) lit ces journaux, pas les fichiers
 * des stockages, que Proxmox réserve aux droits de sauvegarde (`VM.Backup`).
 * @param {{ t: string }[]} lines
 * @param {number} at Fin de la tâche, en millisecondes : l'heure du journal est celle du nœud, sans fuseau.
 * @returns {{ storage: string | null, snapshots: Snapshot[] }}
 */
export function vzdumpLog(lines, at) {
	/** @type {Snapshot[]} */
	const snapshots = [];
	/** @type {Snapshot | null} */
	let current = null;
	let storage = null;
	for (const { t: text } of Array.isArray(lines) ? lines : []) {
		const line = String(text ?? '');
		let match;
		if ((match = line.match(/starting new backup job: vzdump .*--storage (\S+)/))) {
			storage = match[1].replace(/^'|'$/g, '');
		} else if ((match = line.match(/Starting Backup of VM (\d+) \((qemu|lxc)\)/))) {
			current = { id: match[1], kind: match[2] === 'qemu' ? 'vm' : 'ct', at, size: null };
		} else if ((match = line.match(/^INFO: (?:VM|CT) Name: (.+)$/)) && current) {
			current.name = match[1].trim();
		} else if ((match = line.match(/archive file size: ([\d.]+)\s*([KMGT]i?B)/i)) && current) {
			current.size = Math.round(Number(match[1]) * 1024 ** UNITS[match[2].toUpperCase()]);
		} else if (
			// Vers PBS : une ligne par archive (racine, points de montage), à additionner.
			(match = line.match(/: had to backup .+ of (\d+(?:\.\d+)?) ([KMGT]i?B|B) \(/i)) &&
			current
		) {
			current.size =
				(current.size ?? 0) + Math.round(Number(match[1]) * 1024 ** UNITS[match[2].toUpperCase()]);
		} else if ((match = line.match(/Finished Backup of VM (\d+)/)) && current?.id === match[1]) {
			snapshots.push(current);
			current = null;
		} else if ((match = line.match(/ERROR: Backup of VM (\d+) failed - (.*)$/))) {
			snapshots.push({
				...(current?.id === match[1] ? current : { id: match[1], kind: 'vm', at }),
				size: null,
				error: match[2].trim() || t('échec')
			});
			current = null;
		}
	}
	return { storage, snapshots };
}

/**
 * Un instantané de Proxmox Backup Server (`/admin/datastore/{store}/snapshots`). Proxmox y écrit le nom
 * de l'invité en commentaire.
 * @param {any} item
 * @returns {Snapshot}
 */
export function pbsSnapshot(item) {
	return {
		id: String(item['backup-id']),
		kind: String(item['backup-type'] ?? 'host'),
		name: item.comment ? String(item.comment) : undefined,
		at: Number(item['backup-time']) * 1000,
		size: Number(item.size) || null,
		verify: item.verification?.state
	};
}

/**
 * L'alerte des sauvegardes : en retard, en échec à la vérification, ou la dernière tâche en erreur.
 * @param {ReturnType<typeof mapBackups> & { source?: string } | null | undefined} backups
 */
export function backupsAlert(backups) {
	if (!backups) return null;
	const bad = backups.items.filter((item) => item.state === 'failed' || item.state === 'late');
	const taskFailed = backups.task && !backups.task.ok;
	if (!bad.length && !taskFailed) return null;
	const names = bad
		.slice(0, 3)
		.map((item) => item.name)
		.join(', ');
	return {
		title: bad.length ? t('alert.backups', { n: bad.length }) : t('alert.backups.task'),
		meta: [
			names && `${names}${bad.length > 3 ? '…' : ''}`,
			taskFailed && t('alert.backups.task.meta', { status: backups.task?.status })
		]
			.filter(Boolean)
			.join(' · '),
		service: backups.source ?? 'proxmox',
		short: bad.length ? t('{n} en retard', { n: bad.length }) : t('échec')
	};
}

/**
 * Proxmox Backup Server : chaque datastore, ses instantanés, sa place, et sa dernière tâche de sauvegarde.
 * @param {{ url: string, token: string, insecure?: boolean }} config
 * @param {(url: string, options?: any) => Promise<any>} json
 */
export function createPbs(config, json) {
	const base = `${config.url.replace(/\/+$/, '')}/api2/json`;
	const options = {
		headers: { Authorization: `PBSAPIToken=${config.token}` },
		insecure: config.insecure,
		label: 'Proxmox Backup Server'
	};
	/** @param {string} path */
	const get = async (path) => (await json(`${base}${path}`, options)).data;
	/** @param {number} [maxDays] */
	return async (maxDays) => {
		const [stores, usage, tasks] = await Promise.all([
			get('/admin/datastore'),
			get('/status/datastore-usage').catch(() => []),
			get('/nodes/localhost/tasks?typefilter=backup&limit=20').catch(() => [])
		]);
		// shortcut: l'espace de noms racine seulement ; lire `/admin/datastore/{s}/namespace` si quelqu'un range ailleurs.
		const lists = await Promise.all(
			stores.map((/** @type {any} */ store) =>
				get(`/admin/datastore/${encodeURIComponent(store.store)}/snapshots`)
			)
		);
		const used = usage.reduce(
			(/** @type {number} */ sum, /** @type {any} */ s) => sum + (Number(s.used) || 0),
			0
		);
		const total = usage.reduce(
			(/** @type {number} */ sum, /** @type {any} */ s) => sum + (Number(s.total) || 0),
			0
		);
		return mapBackups(lists.flat().map(pbsSnapshot), {
			task: lastTask(tasks),
			store: total ? { used, total } : null,
			maxDays
		});
	};
}
