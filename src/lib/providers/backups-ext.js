import { DEFAULT_BACKUP_DAYS } from './backups.js';
import { t } from '#lib/i18n/t.js';

/**
 * Sauvegardes hors Proxmox (Backrest/Restic, Kopia, Borgmatic, Duplicati) :
 * normalise chaque plan/dépôt/jeu dans la forme commune de `backups.js`, avec `engine` et `group: 'external'`,
 * afin que la carte `SAUVEGARDES` unifie Proxmox et hors-Proxmox sans aucune duplication.
 */

const DAY_MS = 86_400_000;
const RANK = /** @type {Record<string, number>} */ ({ failed: 0, late: 1, ok: 2, none: 3 });

/** @param {unknown} v */
function parseTimeMs(v) {
	if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
		return v < 1e12 ? v * 1000 : v;
	}
	if (typeof v === 'string' && v.trim()) {
		const ms = Date.parse(v);
		if (Number.isFinite(ms) && ms > 0) return ms;
		const num = Number(v);
		if (Number.isFinite(num) && num > 0) return num < 1e12 ? num * 1000 : num;
	}
	return null;
}

/**
 * @param {{
 *   id: string,
 *   name: string,
 *   engine: string,
 *   at: number | null,
 *   size: number | null,
 *   error?: string,
 *   maxDays?: number,
 *   now?: number
 * }} entry
 */
function buildItem({
	id,
	name,
	engine,
	at,
	size,
	error = '',
	maxDays = DEFAULT_BACKUP_DAYS,
	now = Date.now()
}) {
	const ageMs = at !== null ? Math.max(0, now - at) : null;
	const failed = Boolean(error);
	const late = ageMs !== null && ageMs > maxDays * DAY_MS;
	const state = failed ? 'failed' : at === null ? 'none' : late ? 'late' : 'ok';
	return {
		id: `${engine.toLowerCase()}:${id}`,
		kind: 'ext',
		group: /** @type {'external'} */ ('external'),
		engine,
		name,
		state,
		ageMs,
		size,
		count: 1,
		...(failed ? { reason: error } : {})
	};
}

/**
 * @param {any[]} items
 * @param {string} source
 * @param {{ store?: { used: number, total: number } | null, task?: any, maxDays?: number }} [extra]
 */
function buildCard(items, source, extra = {}) {
	const sorted = [...items].sort(
		(a, b) =>
			RANK[a.state] - RANK[b.state] ||
			(b.ageMs ?? 0) - (a.ageMs ?? 0) ||
			a.name.localeCompare(b.name)
	);
	return {
		source,
		total: sorted.length,
		failed: sorted.filter((item) => item.state === 'failed').length,
		late: sorted.filter((item) => item.state === 'late').length,
		maxDays: extra.maxDays ?? DEFAULT_BACKUP_DAYS,
		task: extra.task ?? null,
		store: extra.store ?? null,
		items: sorted
	};
}

/**
 * Backrest (`POST /v1.Backrest/GetSummaryDashboard` ou `/v1.Backrest/GetOperationEvents`).
 * @param {any} data
 * @param {string} source
 * @param {{ maxDays?: number, now?: number }} [opts]
 */
export function mapBackrest(
	data,
	source,
	{ maxDays = DEFAULT_BACKUP_DAYS, now = Date.now() } = {}
) {
	const summaries = Array.isArray(data?.planSummaries) ? data.planSummaries : [];
	if (summaries.length) {
		const items = summaries.map((/** @type {any} */ plan) => {
			const id = String(plan.planId || plan.id || 'plan');
			const rb = plan.recentBackups;
			const backups = Array.isArray(rb) ? rb : [];
			const latest = backups[0] ?? {};
			// Backrest réel (Protobuf JSON) encode `recentBackups` en colonnes parallèles :
			// `{ timestampMs: ["1798..."], status: ["STATUS_SUCCESS"], bytesAdded: ["525875"] }`
			const tsArr = Array.isArray(rb?.timestampMs) ? rb.timestampMs : [];
			const stArr = Array.isArray(rb?.status) ? rb.status : [];
			const bytesArr = Array.isArray(rb?.bytesAdded) ? rb.bytesAdded : [];
			const lastIdx = tsArr.length ? tsArr.length - 1 : 0;
			const lastColTs = tsArr[lastIdx];
			const lastColStatus = stArr[stArr.length - 1];
			const lastColBytes = bytesArr[bytesArr.length - 1];

			const at =
				parseTimeMs(
					plan.lastBackupAt ??
						lastColTs ??
						latest.unixTimeEndMs ??
						latest.unixTimeStartMs ??
						latest.time
				) ?? null;
			const rawSize =
				plan.protectedBytes ??
				plan.totalBytes ??
				plan.bytesScannedLast30days ??
				lastColBytes ??
				latest.bytesAdded ??
				latest.stats?.totalBytes;
			const size =
				rawSize !== undefined && rawSize !== null && Number.isFinite(Number(rawSize))
					? Number(rawSize)
					: null;
			const errCount = Number(plan.recentErrors ?? 0);
			const recentFailed =
				plan.status === 'STATUS_ERROR' ||
				lastColStatus === 'STATUS_ERROR' ||
				latest.status === 'STATUS_ERROR';
			const errMsg =
				recentFailed || errCount > 0
					? String(plan.lastError || t('{n} erreur(s)', { n: errCount || 1 }))
					: '';
			return buildItem({ id, name: id, engine: 'BACKREST', at, size, error: errMsg, maxDays, now });
		});
		return buildCard(items, source, { maxDays });
	}

	const ops = Array.isArray(data?.operations)
		? data.operations
		: Array.isArray(data?.events)
			? data.events
			: [];
	/** @type {Map<string, any>} */
	const byPlan = new Map();
	for (const op of ops) {
		const planId = String(op.planId || op.plan || op.repoId || '');
		if (!planId) continue;
		const at = parseTimeMs(op.unixTimeEndMs ?? op.unixTimeStartMs ?? op.timestamp);
		const prev = byPlan.get(planId);
		if (!prev || (at ?? 0) > (prev.at ?? 0)) {
			const failed =
				op.status === 'STATUS_ERROR' ||
				Boolean(op.displayMessage && /err|fail/i.test(op.displayMessage));
			byPlan.set(
				planId,
				buildItem({
					id: planId,
					name: planId,
					engine: 'BACKREST',
					at,
					size: Number.isFinite(Number(op.bytesAdded)) ? Number(op.bytesAdded) : null,
					error: failed ? String(op.displayMessage || t('échec')) : '',
					maxDays,
					now
				})
			);
		}
	}
	return buildCard([...byPlan.values()], source, { maxDays });
}

/**
 * Kopia Server (`GET /api/v1/sources`).
 * @param {any} data
 * @param {string} source
 * @param {{ maxDays?: number, now?: number }} [opts]
 */
export function mapKopia(data, source, { maxDays = DEFAULT_BACKUP_DAYS, now = Date.now() } = {}) {
	const list = Array.isArray(data?.sources) ? data.sources : Array.isArray(data) ? data : [];
	const items = list.map((/** @type {any} */ entry, /** @type {number} */ idx) => {
		const src = entry?.source ?? entry ?? {};
		const path = String(src.path || src.name || `source-${idx + 1}`);
		const host = src.host ? `${src.host}:` : '';
		const name = `${host}${path}`;
		const snap = entry?.lastSnapshot ?? {};
		const at = parseTimeMs(snap.startTime ?? snap.endTime ?? entry?.lastSnapshotTime);
		const stats = snap.stats ?? snap.rootEntry?.summ ?? {};
		const rawSize = stats.totalSize ?? stats.size ?? entry?.totalSize;
		const size = Number.isFinite(Number(rawSize)) ? Number(rawSize) : null;
		const err = entry?.currentTask?.error || snap.error || '';
		return buildItem({
			id: name,
			name,
			engine: 'KOPIA',
			at,
			size,
			error: err ? String(err) : '',
			maxDays,
			now
		});
	});
	return buildCard(items, source, { maxDays });
}

/**
 * Extrait les métriques Borgmatic depuis du texte Prometheus (`/metrics`) ou un payload JSON.
 * @param {string | any} raw
 * @param {string} source
 * @param {{ maxDays?: number, now?: number }} [opts]
 */
export function mapBorgmatic(
	raw,
	source,
	{ maxDays = DEFAULT_BACKUP_DAYS, now = Date.now() } = {}
) {
	if (typeof raw === 'string' && !raw.trim().startsWith('{') && !raw.trim().startsWith('[')) {
		/** @type {Map<string, { at: number | null, size: number | null, errors: number }>} */
		const repos = new Map();
		for (const line of raw.split(/\r?\n/)) {
			if (!line || line.startsWith('#')) continue;
			const m =
				/^([a-zA-Z_:][a-zA-Z0-9_:]*)(?:\{([^}]*)\})?\s+([+-]?\d+(?:\.\d+)?(?:e[+-]?\d+)?)/i.exec(
					line.trim()
				);
			if (!m) continue;
			const [, metric, labelsRaw = '', valStr] = m;
			const val = Number(valStr);
			if (!Number.isFinite(val)) continue;
			const repoMatch = /repository="([^"]+)"/.exec(labelsRaw);
			const repo = repoMatch?.[1] || source;
			const cur = repos.get(repo) ?? { at: null, size: null, errors: 0 };
			if (
				metric === 'borgmatic_last_backup_timestamp_seconds' ||
				metric === 'borg_last_backup_timestamp'
			) {
				cur.at = parseTimeMs(val);
			} else if (
				metric === 'borg_repository_deduplicated_compressed_size_bytes' ||
				metric === 'borg_unique_csize_bytes' ||
				metric === 'borgmatic_repository_size_bytes'
			) {
				cur.size = val;
			} else if (metric === 'borgmatic_errors_total' || metric === 'borg_errors_total') {
				cur.errors = val;
			}
			repos.set(repo, cur);
		}
		const items = [...repos.entries()].map(([repo, info]) => {
			const shortName = repo.split(/[/\\]/).filter(Boolean).pop() || repo;
			return buildItem({
				id: repo,
				name: shortName,
				engine: 'BORGMATIC',
				at: info.at,
				size: info.size,
				error: info.errors > 0 ? t('{n} erreur(s)', { n: info.errors }) : '',
				maxDays,
				now
			});
		});
		return buildCard(items, source, { maxDays });
	}

	const payload = typeof raw === 'string' ? JSON.parse(raw) : raw;
	const list = Array.isArray(payload)
		? payload
		: Array.isArray(payload?.repositories)
			? payload.repositories
			: Array.isArray(payload?.backups)
				? payload.backups
				: [];
	const items = list.map((/** @type {any} */ repo, /** @type {number} */ i) => {
		const id = String(repo.name || repo.repository || `repo-${i + 1}`);
		const at = parseTimeMs(repo.lastBackupAt ?? repo.time ?? repo.timestamp);
		const size = Number.isFinite(Number(repo.dedupSize ?? repo.size))
			? Number(repo.dedupSize ?? repo.size)
			: null;
		const err = repo.error ? String(repo.error) : '';
		return buildItem({ id, name: id, engine: 'BORGMATIC', at, size, error: err, maxDays, now });
	});
	return buildCard(items, source, { maxDays });
}

/**
 * Duplicati (`GET /api/v1/backups`).
 * @param {any} data
 * @param {string} source
 * @param {{ maxDays?: number, now?: number }} [opts]
 */
export function mapDuplicati(
	data,
	source,
	{ maxDays = DEFAULT_BACKUP_DAYS, now = Date.now() } = {}
) {
	const list = Array.isArray(data) ? data : Array.isArray(data?.Backups) ? data.Backups : [];
	const items = list.map((/** @type {any} */ entry, /** @type {number} */ idx) => {
		const b = entry?.Backup ?? entry ?? {};
		const meta = b.Metadata ?? entry?.Metadata ?? {};
		const id = String(b.ID || b.id || `job-${idx + 1}`);
		const name = String(b.Name || b.name || id);
		const at = parseTimeMs(meta.LastBackupDate ?? meta.LastBackupFinished);
		const sizeRaw = meta.TargetSizeString ? null : (meta.TargetFilesSize ?? meta.KnownFileSize);
		const size = Number.isFinite(Number(sizeRaw)) ? Number(sizeRaw) : null;
		const errors = Number(meta.LastErrorCount ?? 0);
		const err = errors > 0 ? t('{n} erreur(s)', { n: errors }) : '';
		return buildItem({ id, name, engine: 'DUPLICATI', at, size, error: err, maxDays, now });
	});
	return buildCard(items, source, { maxDays });
}

/**
 * Assemble plusieurs relevés `backups` (Proxmox/PBS + Backrest/Kopia/Borgmatic/Duplicati) en une seule carte.
 * @param {any[]} cards
 * @param {string} [sourceName]
 */
export function mergeBackupCards(cards, sourceName) {
	const valid = cards.filter(Boolean);
	if (!valid.length) return null;
	if (valid.length === 1 && !sourceName) return valid[0];

	const items = valid.flatMap((card) =>
		(card.items ?? []).map((/** @type {any} */ item) => ({
			...item,
			// Deux sources peuvent donner le même numéro : la carte les distingue par là.
			source: item.source ?? card.source,
			group: item.group ?? 'proxmox',
			engine: item.engine ?? (card.kind === 'pbs' ? 'PBS' : 'PVE')
		}))
	);
	items.sort(
		(a, b) =>
			(RANK[a.state] ?? 9) - (RANK[b.state] ?? 9) ||
			(b.ageMs ?? 0) - (a.ageMs ?? 0) ||
			a.name.localeCompare(b.name)
	);
	const stores = valid.map((c) => c.store).filter((s) => s && s.total > 0);
	const store = stores.length
		? {
				used: stores.reduce((s, st) => s + st.used, 0),
				total: stores.reduce((s, st) => s + st.total, 0)
			}
		: null;
	const tasks = valid.map((c) => c.task).filter(Boolean);
	const task =
		tasks.find((tk) => !tk.ok) ??
		(tasks.length ? tasks.reduce((a, b) => (b.ageMs < a.ageMs ? b : a)) : null);

	return {
		source:
			sourceName ??
			valid
				.map((c) => c.source)
				.filter(Boolean)
				.join(' + '),
		total: valid.reduce((s, c) => s + (c.total ?? 0), 0),
		failed: items.filter((item) => item.state === 'failed').length,
		late: items.filter((item) => item.state === 'late').length,
		maxDays: Math.min(...valid.map((c) => c.maxDays ?? DEFAULT_BACKUP_DAYS)),
		task,
		store,
		items
	};
}
