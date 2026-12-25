import { t } from '#lib/i18n/t.js';

/**
 * Normalisation CI / Automatisations (GitLab CI, Woodpecker CI, n8n) vers la carte
 * `automations` (`AUTOMATISATIONS // CI`) et les alertes POULS.
 */

const DAY_MS = 86_400_000;
const RANK = /** @type {Record<string, number>} */ ({ failed: 0, running: 1, ok: 2, paused: 3 });

/** @param {unknown} v */
const ageMsFrom = (v, now = Date.now()) => {
	const ms = typeof v === 'string' || typeof v === 'number' ? Date.parse(String(v)) : NaN;
	return Number.isFinite(ms) && ms > 0 ? Math.max(0, now - ms) : null;
};

/** @param {string} raw */
function normalizeCiStatus(raw) {
	const s = String(raw ?? '').toLowerCase();
	if (s === 'failed' || s === 'error' || s === 'killed') return 'failed';
	if (s === 'running' || s === 'pending' || s === 'created' || s === 'waiting') return 'running';
	if (s === 'canceled' || s === 'skipped' || s === 'declined') return 'paused';
	return 'ok';
}

/**
 * GitLab CI : projets + pipelines + runners.
 * @param {Array<{ project: any, pipelines: any[] }>} entries
 * @param {any[]} runners
 * @param {string} source
 * @param {{ href?: string | null, now?: number }} [opts]
 */
export function mapGitlab(entries, runners, source, { href = null, now = Date.now() } = {}) {
	const runs = entries.flatMap(({ project, pipelines }) => {
		const p = Array.isArray(pipelines) ? pipelines[0] : null;
		if (!p) return [];
		const status = normalizeCiStatus(p.status);
		const ageMs = ageMsFrom(p.updated_at || p.created_at, now);
		return [
			{
				id: `${source}:gl:${project.id}:${p.id}`,
				kind: /** @type {'ci'} */ ('ci'),
				engine: 'GITLAB',
				source,
				name: String(project.path_with_namespace || project.name || `#${project.id}`),
				ref: String(p.ref ?? ''),
				status,
				ageMs,
				durationSec: Number.isFinite(Number(p.duration)) ? Math.round(Number(p.duration)) : null,
				href: p.web_url || project.web_url || href
			}
		];
	});
	const runnerList = Array.isArray(runners) ? runners : [];
	const runnersOnline = runnerList.filter((r) => r?.online || r?.status === 'online').length;
	return {
		kind: /** @type {'ci'} */ ('ci'),
		engine: 'GITLAB',
		source,
		href,
		runnersOnline,
		runnersTotal: runnerList.length,
		runs
	};
}

/**
 * Woodpecker CI : repos actifs + dernier pipeline.
 * @param {Array<{ repo: any, pipelines: any[] }>} entries
 * @param {string} source
 * @param {{ href?: string | null, now?: number }} [opts]
 */
export function mapWoodpecker(entries, source, { href = null, now = Date.now() } = {}) {
	const baseHref = href ? href.replace(/\/+$/, '') : '';
	const runs = entries.flatMap(({ repo, pipelines }) => {
		const p = Array.isArray(pipelines) ? pipelines[0] : null;
		if (!p) return [];
		const status = normalizeCiStatus(p.status);
		const atSec = Number(p.finished || p.started || p.created || 0);
		const ageMs = atSec > 0 ? Math.max(0, now - atSec * 1000) : null;
		const fullName = String(repo.full_name || `${repo.owner ?? ''}/${repo.name ?? ''}` || repo.id);
		const durationSec =
			p.started && p.finished && p.finished >= p.started
				? Math.round(p.finished - p.started)
				: null;
		return [
			{
				id: `${source}:wp:${repo.id}:${p.number ?? p.id}`,
				kind: /** @type {'ci'} */ ('ci'),
				engine: 'WOODPECKER',
				source,
				name: fullName,
				ref: String(p.branch || p.event || ''),
				status,
				ageMs,
				durationSec,
				href: baseHref ? `${baseHref}/repos/${repo.id}/pipeline/${p.number ?? ''}` : null
			}
		];
	});
	return {
		kind: /** @type {'ci'} */ ('ci'),
		engine: 'WOODPECKER',
		source,
		href,
		runnersOnline: null,
		runnersTotal: null,
		runs
	};
}

/**
 * n8n (`/api/v1/workflows` + `/api/v1/executions`).
 * @param {any[]} workflows
 * @param {any[]} executions
 * @param {string} source
 * @param {{ href?: string | null, now?: number }} [opts]
 */
export function mapN8n(workflows, executions, source, { href = null, now = Date.now() } = {}) {
	const baseHref = href ? href.replace(/\/+$/, '') : '';
	const execList = Array.isArray(executions) ? executions : [];
	/** @type {Map<string, any>} */
	const lastExecByWf = new Map();
	let failures24h = 0;

	for (const ex of execList) {
		const wfId = String(ex?.workflowId ?? '');
		if (!wfId) continue;
		const at = ex.stoppedAt || ex.startedAt;
		const ageMs = ageMsFrom(at, now);
		const st = String(ex.status ?? (ex.finished === false ? 'running' : 'success')).toLowerCase();
		if (st === 'error' || st === 'crashed' || st === 'failed') {
			if (ageMs === null || ageMs <= DAY_MS) failures24h += 1;
		}
		if (!lastExecByWf.has(wfId)) {
			lastExecByWf.set(wfId, { ex, ageMs, st });
		}
	}

	const wfList = Array.isArray(workflows) ? workflows : [];
	const runs = wfList
		.filter((wf) => wf && (wf.active || lastExecByWf.has(String(wf.id))))
		.map((wf) => {
			const id = String(wf.id);
			const hit = lastExecByWf.get(id);
			const status =
				hit?.st === 'error' || hit?.st === 'crashed' || hit?.st === 'failed'
					? 'failed'
					: hit?.st === 'running' || hit?.st === 'waiting'
						? 'running'
						: wf.active
							? 'ok'
							: 'paused';
			return {
				id: `${source}:n8n:${id}`,
				kind: /** @type {'n8n'} */ ('n8n'),
				engine: 'N8N',
				source,
				name: String(wf.name || id),
				ref: wf.active ? 'actif' : 'inactif',
				status,
				ageMs: hit?.ageMs ?? null,
				durationSec: null,
				href: baseHref ? `${baseHref}/workflow/${id}` : null
			};
		});

	return {
		kind: /** @type {'n8n'} */ ('n8n'),
		engine: 'N8N',
		source,
		href,
		activeWorkflows: wfList.filter((w) => w?.active).length,
		totalWorkflows: wfList.length,
		failures24h,
		runs
	};
}

/**
 * Assemble plusieurs sources CI et n8n pour la carte `automations`.
 * @param {any[]} entries
 * @param {string} [sourceName]
 */
export function mergeAutomations(entries, sourceName) {
	const valid = entries.filter(Boolean);
	const runs = valid
		.flatMap((e) => e.runs ?? [])
		.sort(
			(a, b) =>
				(RANK[a.status] ?? 9) - (RANK[b.status] ?? 9) ||
				(a.ageMs ?? Infinity) - (b.ageMs ?? Infinity) ||
				a.name.localeCompare(b.name)
		);
	const runnersOnline = valid.some((e) => typeof e.runnersOnline === 'number')
		? valid.reduce((s, e) => s + (e.runnersOnline ?? 0), 0)
		: null;
	const runnersTotal = valid.some((e) => typeof e.runnersTotal === 'number')
		? valid.reduce((s, e) => s + (e.runnersTotal ?? 0), 0)
		: null;
	const failures24h = runs.filter(
		(r) => r.status === 'failed' && (r.ageMs === null || r.ageMs <= DAY_MS)
	).length;
	const runningCount = runs.filter((r) => r.status === 'running').length;

	return {
		source:
			sourceName ??
			valid
				.map((e) => e.source)
				.filter(Boolean)
				.join(' + '),
		hasCi: valid.some((e) => e.kind === 'ci'),
		hasN8n: valid.some((e) => e.kind === 'n8n'),
		runnersOnline,
		runnersTotal,
		failures24h,
		runningCount,
		total: runs.length,
		runs: runs.slice(0, 40)
	};
}

/**
 * Alertes POULS sur échecs CI / n8n récents (<24h) ou runners totalement hors ligne.
 * @param {ReturnType<typeof mergeAutomations> | null | undefined} card
 */
export function automationsAlerts(card) {
	if (!card) return [];
	/** @type {any[]} */
	const alerts = [];
	const recentFailed = (card.runs ?? []).filter(
		(r) => r.status === 'failed' && (r.ageMs === null || r.ageMs <= DAY_MS)
	);
	if (recentFailed.length) {
		const sample = recentFailed
			.slice(0, 2)
			.map((r) => r.name)
			.join(', ');
		alerts.push({
			id: 'automations:failed',
			title: t(
				{ one: '{n} automatisation en échec', other: '{n} automatisations en échec' },
				{ n: recentFailed.length }
			),
			meta: `${sample}${recentFailed.length > 2 ? '…' : ''}`,
			severity: 'warning',
			warn: true,
			href: recentFailed[0].href ?? undefined
		});
	}
	if (typeof card.runnersTotal === 'number' && card.runnersTotal > 0 && card.runnersOnline === 0) {
		alerts.push({
			id: 'automations:runners',
			title: t('Aucun runner CI en ligne'),
			meta: `0 / ${card.runnersTotal} runners`,
			severity: 'critical'
		});
	}
	return alerts;
}
