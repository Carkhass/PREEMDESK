import { t } from '#lib/i18n/t.js';

/**
 * Forme neutre d'une carte Git (dépôts, commits, PR, actions, activité, trafic) :
 * conçue pour accueillir Forgejo ou GitLab plus tard sans rien changer à la carte ni au filtrage.
 *
 * @typedef {'ok' | 'fail' | 'running' | 'none'} CiState
 * @typedef {{
 *   id: string,
 *   workflowId?: string,
 *   name: string,
 *   title?: string,
 *   branch: string,
 *   isMain: boolean,
 *   status: 'ok' | 'fail' | 'running' | 'cancelled' | 'other',
 *   durationSec: number | null,
 *   at: number | null,
 *   sha: string,
 *   href: string | null
 * }} GitRun
 * @typedef {{
 *   number: number,
 *   title: string,
 *   author: string,
 *   at: number | null,
 *   conflict: boolean,
 *   conflictChecked?: boolean,
 *   checks: 'ok' | 'fail' | 'pending' | 'none',
 *   reviewRequested: boolean,
 *   draft: boolean,
 *   href: string | null
 * }} GitPr
 * @typedef {{
 *   sha: string,
 *   message: string,
 *   author: string,
 *   at: number | null,
 *   ci: CiState,
 *   href: string | null
 * }} GitCommit
 * @typedef {{
 *   status: 'ok' | 'pending' | 'budget' | 'unavailable' | 'unloaded',
 *   weeks26: number[],
 *   total12: number,
 *   total26: number
 * }} GitActivity
 * @typedef {{
 *   status: 'ok' | 'forbidden' | 'unavailable' | 'unloaded',
 *   noToken?: boolean,
 *   viewsTotal: number,
 *   viewsUniques: number,
 *   clonesTotal: number,
 *   clonesUniques: number,
 *   days: { date: string, views: number, viewsUniques: number, clones: number, clonesUniques: number }[],
 *   referrers: { name: string, count: number, uniques: number }[],
 *   paths: { path: string, count: number, uniques: number }[]
 * }} GitTraffic
 * @typedef {{
 *   id: string,
 *   owner: string,
 *   name: string,
 *   href: string | null,
 *   branch: string,
 *   isPublic: boolean,
 *   error: null | 'not_found' | 'forbidden' | 'unavailable',
 *   stars: number | null,
 *   openIssues: number | null,
 *   release: { tag: string, publishedAt: number | null, href: string | null, prerelease?: boolean } | null,
 *   mainCi: CiState,
 *   quiet: boolean,
 *   reviewCount: number,
 *   conflictCount: number,
 *   conflictsUnchecked: number,
 *   prCount: number,
 *   runs: GitRun[],
 *   prs: GitPr[],
 *   commits: GitCommit[],
 *   activity: GitActivity,
 *   traffic: GitTraffic | null
 * }} GitRepo
 * @typedef {{
 *   source: string,
 *   provider: string,
 *   authenticated?: boolean,
 *   outside?: boolean,
 *   selected?: string | null,
 *   stale?: boolean,
 *   staleAt?: number | null,
 *   rateLimited?: boolean,
 *   rateResetAt?: number | null,
 *   note?: string | null,
 *   repos: GitRepo[],
 *   summary: { total: number, failCount: number, reviewCount: number, conflictCount: number, conflictsUnchecked?: number }
 * }} GitData
 */

import { isGitHubRepo, MAX_GITHUB_REPOS } from '#lib/sources/github.js';

const QUIET_MS = 60 * 86_400_000;
const MAX_TEXT = 240;

/**
 * Assainit un texte de tiers : retire les caractères de contrôle, limite la longueur.
 * @param {unknown} value
 * @param {number} [max]
 */
export function cleanText(value, max = MAX_TEXT) {
	// eslint-disable-next-line no-control-regex
	const text = String(value ?? '')
		.replace(/[\u0000-\u001f\u007f]+/g, ' ')
		.trim();
	return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/**
 * Première ligne d'un message de commit, assainie.
 * @param {unknown} message
 */
export function firstLine(message) {
	const line = String(message ?? '').split(/\r?\n/, 1)[0] ?? '';
	return cleanText(line, MAX_TEXT);
}

/**
 * Horodatage ISO en millisecondes, ou `null`.
 * @param {unknown} value
 */
export function parseTime(value) {
	if (typeof value !== 'string' || !value) return null;
	const ms = Date.parse(value);
	return Number.isFinite(ms) ? ms : null;
}

/**
 * Vérifie ou construit un lien GitHub strictement limité à `https://github.com/…`.
 * @param {unknown} raw
 * @returns {string | null}
 */
export function safeGitHubHref(raw) {
	if (typeof raw !== 'string') return null;
	// eslint-disable-next-line no-control-regex
	if (/[\u0000-\u001f\u007f\s]/.test(raw)) return null;
	try {
		const url = new URL(raw);
		if (url.protocol !== 'https:' || url.hostname !== 'github.com' || url.port) return null;
		if (url.username || url.password) return null;
		return url.href;
	} catch {
		return null;
	}
}

/**
 * Construit un lien sûr vers un dépôt GitHub ou l'une de ses pages.
 * @param {string} owner
 * @param {string} name
 * @param {string} [subpath]
 * @returns {string | null}
 */
export function githubRepoHref(owner, name, subpath = '') {
	if (!isGitHubRepo(`${owner}/${name}`)) return null;
	return safeGitHubHref(`https://github.com/${owner}/${name}${subpath}`);
}

/**
 * Normalise et dédoublonne une liste de dépôts `propriétaire/nom`.
 * @param {unknown} raw
 * @returns {string[]}
 */
export function normalizeRepos(raw) {
	if (!Array.isArray(raw)) return [];
	/** @type {string[]} */
	const out = [];
	const seen = new Set();
	for (const entry of raw) {
		const slug = typeof entry === 'string' ? entry.trim() : '';
		if (!isGitHubRepo(slug)) continue;
		const key = slug.toLowerCase();
		if (seen.has(key)) continue;
		seen.add(key);
		out.push(slug);
		if (out.length >= MAX_GITHUB_REPOS) break;
	}
	return out;
}

/**
 * Traduit le statut/conclusion d'une exécution GitHub Actions vers le statut neutre.
 * @param {unknown} status
 * @param {unknown} conclusion
 * @returns {GitRun['status']}
 */
export function mapRunStatus(status, conclusion) {
	const st = String(status ?? '').toLowerCase();
	if (
		st === 'queued' ||
		st === 'in_progress' ||
		st === 'waiting' ||
		st === 'pending' ||
		st === 'requested'
	) {
		return 'running';
	}
	const c = String(conclusion ?? '').toLowerCase();
	if (c === 'success') return 'ok';
	if (c === 'failure' || c === 'timed_out' || c === 'startup_failure' || c === 'action_required') {
		return 'fail';
	}
	if (c === 'cancelled' || c === 'skipped' || c === 'stale') return 'cancelled';
	return 'other';
}

/**
 * Traduit la réponse `GET /repos/{o}/{r}/actions/runs` en liste d'exécutions neutre.
 * Les exécutions issues d'une PR (`pull_request`, `pull_request_target`) ou d'un fork dont la branche
 * s'appelle aussi `main` ne comptent jamais comme branche principale du dépôt.
 * @param {any} payload
 * @param {string} owner
 * @param {string} name
 * @param {string} defaultBranch
 * @returns {GitRun[]}
 */
export function mapGitHubRuns(payload, owner, name, defaultBranch) {
	const list = Array.isArray(payload?.workflow_runs) ? payload.workflow_runs : [];
	const expectedRepo = `${owner}/${name}`.toLowerCase();
	return list.slice(0, 20).map((/** @type {any} */ run, /** @type {number} */ i) => {
		const started = parseTime(run?.run_started_at ?? run?.created_at);
		const updated = parseTime(run?.updated_at);
		const durationSec =
			started !== null && updated !== null && updated >= started
				? Math.round((updated - started) / 1000)
				: null;
		const branch = cleanText(run?.head_branch ?? '', 80);
		const event = String(run?.event ?? '').toLowerCase();
		const isPrEvent = event === 'pull_request' || event === 'pull_request_target';
		const headRepo = String(run?.head_repository?.full_name ?? '').toLowerCase();
		const isFork = Boolean(headRepo && headRepo !== expectedRepo);
		const numId = Number(run?.id);
		const sha = /^[0-9a-f]{7,40}$/i.test(String(run?.head_sha ?? ''))
			? String(run.head_sha).slice(0, 7)
			: '';
		const runName = cleanText(run?.name ?? t('Action'), 100);
		const displayTitle = cleanText(run?.display_title ?? '', 180);
		const workflowId =
			run?.workflow_id !== undefined && run?.workflow_id !== null
				? String(run.workflow_id)
				: runName;
		return {
			id: Number.isInteger(numId) && numId > 0 ? String(numId) : `run-${i}`,
			workflowId,
			name: runName,
			...(displayTitle ? { title: displayTitle } : {}),
			branch: branch || defaultBranch,
			isMain: !isPrEvent && !isFork && branch === defaultBranch,
			status: mapRunStatus(run?.status, run?.conclusion),
			durationSec,
			at: updated ?? started,
			sha,
			href:
				Number.isInteger(numId) && numId > 0
					? githubRepoHref(owner, name, `/actions/runs/${numId}`)
					: null
		};
	});
}

/**
 * Retient, pour chaque workflow présent sur le commit le plus récent de `main`, sa dernière exécution :
 * - si un workflow tourne encore (`running`) sur ce commit récent, on reprend sa dernière exécution
 *   terminée sur un commit précédent de `main` (évite une fausse fin de panne pendant qu'il tourne) ;
 * - un workflow absent du commit récent (ex. workflow supprimé) ne compte plus.
 * @param {GitRun[]} runs
 * @returns {GitRun[]}
 */
export function latestMainWorkflowRuns(runs) {
	const mainRuns = runs.filter((run) => run.isMain).sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
	if (!mainRuns.length) return [];
	const latestSha = mainRuns[0].sha;
	const onLatestCommit = latestSha ? mainRuns.filter((run) => run.sha === latestSha) : mainRuns;
	/** @type {Map<string, GitRun>} */
	const byWorkflow = new Map();
	for (const run of onLatestCommit) {
		const key = run.workflowId || run.name;
		if (!byWorkflow.has(key)) byWorkflow.set(key, run);
	}
	/** @type {GitRun[]} */
	const resolved = [];
	for (const [key, run] of byWorkflow) {
		if (run.status !== 'running') {
			resolved.push(run);
		} else {
			// Workflow en cours sur le commit récent : reprendre sa dernière exécution terminée sur `main`.
			const prevFinished = mainRuns.find(
				(r) => (r.workflowId || r.name) === key && r.status !== 'running'
			);
			resolved.push(prevFinished ?? run);
		}
	}
	return resolved;
}

/**
 * État CI de la branche principale : sur le commit le plus récent de `main`, dernière exécution de
 * CHAQUE workflow (avec repli sur sa dernière exécution terminée si un workflow tourne encore) ;
 * un seul échec suffit.
 * @param {GitRun[]} runs
 * @returns {CiState}
 */
export function mainBranchCi(runs) {
	const perWorkflow = latestMainWorkflowRuns(runs);
	if (!perWorkflow.length) return 'none';
	if (perWorkflow.some((run) => run.status === 'fail')) return 'fail';
	if (perWorkflow.some((run) => run.status === 'ok')) return 'ok';
	if (perWorkflow.some((run) => run.status === 'running')) return 'running';
	return 'none';
}

/**
 * Déduit l'état des GitHub Actions d'une PR depuis `GET /repos/{o}/{r}/actions/runs?head_sha=…`
 * (droit Actions: read, sans exiger de droit Checks inexistant sur un jeton fin).
 * @param {any} payload
 * @returns {GitPr['checks']}
 */
export function mapPrActionRuns(payload) {
	const raw = Array.isArray(payload?.workflow_runs) ? payload.workflow_runs : [];
	if (!raw.length) return 'none';
	const sorted = [...raw].sort(
		(a, b) =>
			(parseTime(b?.updated_at ?? b?.created_at) ?? 0) -
			(parseTime(a?.updated_at ?? a?.created_at) ?? 0)
	);
	/** @type {Map<string, GitRun['status']>} */
	const byWorkflow = new Map();
	for (const run of sorted) {
		const key =
			run?.workflow_id !== undefined && run?.workflow_id !== null
				? String(run.workflow_id)
				: String(run?.name ?? '');
		if (byWorkflow.has(key)) continue;
		byWorkflow.set(key, mapRunStatus(run?.status, run?.conclusion));
	}
	let pending = false;
	let hasOk = false;
	for (const status of byWorkflow.values()) {
		if (status === 'fail') return 'fail';
		if (status === 'running') pending = true;
		else if (status === 'ok') hasOk = true;
	}
	if (pending) return 'pending';
	return hasOk ? 'ok' : 'none';
}

/**
 * Traduit la liste des PR ouvertes et leurs détails optionnels (conflits + état Actions).
 * Indique également combien de PR ouvertes n'ont pas eu leur statut de conflit vérifié (`/pulls/{n}`).
 * @param {any} listPayload
 * @param {string} owner
 * @param {string} name
 * @param {Map<number, { detail?: any, runs?: any }>} [details]
 * @returns {{ prs: GitPr[], prCount: number, conflictsUnchecked: number }}
 */
export function mapGitHubPrs(listPayload, owner, name, details = new Map()) {
	const list = Array.isArray(listPayload) ? listPayload : [];
	let checkedCount = 0;
	for (const pr of list) {
		const num = Number(pr?.number);
		if (Number.isInteger(num) && num > 0 && details.get(num)?.detail !== undefined) {
			checkedCount += 1;
		}
	}
	const prs = list.slice(0, 10).map((/** @type {any} */ pr) => {
		const num = Number(pr?.number);
		const validNum = Number.isInteger(num) && num > 0 ? num : 0;
		const extra = details.get(validNum);
		const conflictChecked = extra?.detail !== undefined;
		const mergeableState = String(extra?.detail?.mergeable_state ?? '').toLowerCase();
		const conflict = mergeableState === 'dirty' || extra?.detail?.mergeable === false;
		const checks = extra?.runs ? mapPrActionRuns(extra.runs) : 'none';
		const requested =
			(Array.isArray(pr?.requested_reviewers) && pr.requested_reviewers.length > 0) ||
			(Array.isArray(pr?.requested_teams) && pr.requested_teams.length > 0);
		return {
			number: validNum,
			title: cleanText(pr?.title ?? '', 180),
			author: cleanText(pr?.user?.login ?? '', 60),
			at: parseTime(pr?.created_at ?? pr?.updated_at),
			conflict,
			conflictChecked,
			checks,
			reviewRequested: requested && !pr?.draft,
			draft: Boolean(pr?.draft),
			href: validNum ? githubRepoHref(owner, name, `/pull/${validNum}`) : null
		};
	});
	return {
		prs,
		prCount: list.length,
		conflictsUnchecked: Math.max(0, list.length - checkedCount)
	};
}

/**
 * Traduit `GET /repos/{o}/{r}/commits` et associe l'état CI connu des runs.
 * @param {any} payload
 * @param {string} owner
 * @param {string} name
 * @param {GitRun[]} runs
 * @returns {GitCommit[]}
 */
export function mapGitHubCommits(payload, owner, name, runs) {
	const list = Array.isArray(payload) ? payload : [];
	/** @type {Map<string, CiState>} */
	const bySha = new Map();
	for (const run of runs) {
		if (!run.sha || bySha.has(run.sha)) continue;
		if (run.status === 'fail' || run.status === 'ok' || run.status === 'running') {
			bySha.set(run.sha, run.status);
		}
	}
	return list.slice(0, 15).map((/** @type {any} */ item) => {
		const rawSha = String(item?.sha ?? '');
		const validSha = /^[0-9a-f]{7,40}$/i.test(rawSha);
		const sha = validSha ? rawSha.slice(0, 7) : '';
		return {
			sha,
			message: firstLine(item?.commit?.message),
			author: cleanText(item?.author?.login ?? item?.commit?.author?.name ?? '', 60),
			at: parseTime(item?.commit?.author?.date ?? item?.commit?.committer?.date),
			ci: bySha.get(sha) ?? 'none',
			href: validSha ? githubRepoHref(owner, name, `/commit/${rawSha}`) : null
		};
	});
}

/**
 * Traduit `GET /repos/{o}/{r}/stats/commit_activity` (52 semaines dimanche→samedi) en 26 semaines
 * lundi→dimanche (182 cases), plus les totaux 12 et 26 semaines.
 * @param {any} payload
 * @returns {GitActivity}
 */
export function mapGitHubActivity(payload) {
	if (!Array.isArray(payload) || !payload.length) {
		return { status: 'unavailable', weeks26: [], total12: 0, total26: 0 };
	}
	// GitHub renvoie les semaines dans l'ordre chronologique, chaque `days` commençant le dimanche (index 0).
	const recent = payload.slice(-27);
	/** @type {number[]} */
	const dailySunToSat = [];
	for (const week of recent) {
		const days =
			Array.isArray(week?.days) && week.days.length === 7 ? week.days : [0, 0, 0, 0, 0, 0, 0];
		for (const n of days) {
			const val = Number(n);
			dailySunToSat.push(Number.isFinite(val) && val > 0 ? Math.round(val) : 0);
		}
	}
	// Aligne sur lundi→dimanche : décale de +1 jour pour que l'indice 0 de chaque bloc de 7 soit lundi.
	// Si 27 semaines (189 jours), les indices 1..182 forment 26 semaines exactes lundi→dimanche ; sinon on complète.
	let weeks26;
	if (dailySunToSat.length >= 183) {
		// Prend les 182 jours finissant sur le dernier dimanche (ou décale la dernière semaine).
		const shifted = dailySunToSat.slice(1);
		weeks26 = shifted.slice(-182);
	} else {
		const shifted = dailySunToSat.slice(1);
		weeks26 = [...new Array(Math.max(0, 182 - shifted.length)).fill(0), ...shifted].slice(-182);
	}
	const total26 = weeks26.reduce((sum, n) => sum + n, 0);
	const total12 = weeks26.slice(-84).reduce((sum, n) => sum + n, 0);
	return { status: 'ok', weeks26, total12, total26 };
}

/**
 * Traduit les 4 endpoints `/traffic/*` (vues, clones, origines, pages) sur 14 jours glissants.
 * @param {{ views?: any, clones?: any, referrers?: any, paths?: any }} raw
 * @returns {GitTraffic}
 */
export function mapGitHubTraffic({ views, clones, referrers, paths }) {
	const vMap = new Map();
	for (const entry of Array.isArray(views?.views) ? views.views : []) {
		const key = String(entry?.timestamp ?? '').slice(0, 10);
		if (!key) continue;
		vMap.set(key, {
			views: Math.max(0, Number(entry?.count) || 0),
			viewsUniques: Math.max(0, Number(entry?.uniques) || 0)
		});
	}
	const cMap = new Map();
	for (const entry of Array.isArray(clones?.clones) ? clones.clones : []) {
		const key = String(entry?.timestamp ?? '').slice(0, 10);
		if (!key) continue;
		cMap.set(key, {
			clones: Math.max(0, Number(entry?.count) || 0),
			clonesUniques: Math.max(0, Number(entry?.uniques) || 0)
		});
	}
	const allDates = [...new Set([...vMap.keys(), ...cMap.keys()])].sort().slice(-14);
	const days = allDates.map((date) => ({
		date,
		views: vMap.get(date)?.views ?? 0,
		viewsUniques: vMap.get(date)?.viewsUniques ?? 0,
		clones: cMap.get(date)?.clones ?? 0,
		clonesUniques: cMap.get(date)?.clonesUniques ?? 0
	}));
	const refs = (Array.isArray(referrers) ? referrers : [])
		.slice(0, 4)
		.map((/** @type {any} */ r) => ({
			name: cleanText(r?.referrer ?? '', 80),
			count: Math.max(0, Number(r?.count) || 0),
			uniques: Math.max(0, Number(r?.uniques) || 0)
		}));
	const topPaths = (Array.isArray(paths) ? paths : []).slice(0, 4).map((/** @type {any} */ p) => ({
		path: cleanText(p?.path ?? '', 120),
		count: Math.max(0, Number(p?.count) || 0),
		uniques: Math.max(0, Number(p?.uniques) || 0)
	}));
	return {
		status: 'ok',
		viewsTotal: Math.max(0, Number(views?.count) || 0),
		viewsUniques: Math.max(0, Number(views?.uniques) || 0),
		clonesTotal: Math.max(0, Number(clones?.count) || 0),
		clonesUniques: Math.max(0, Number(clones?.uniques) || 0),
		days,
		referrers: refs,
		paths: topPaths
	};
}

/**
 * Un dépôt demande une action s'il a un échec sur main, un conflit ou une PR à relire.
 * @param {Pick<GitRepo, 'mainCi' | 'reviewCount' | 'conflictCount'>} repo
 */
export function repoNeedsAction(repo) {
	return repo.mainCi === 'fail' || repo.reviewCount > 0 || repo.conflictCount > 0;
}

/**
 * Calcule les totaux de synthèse à partir des dépôts visibles.
 * @param {GitRepo[]} repos
 */
export function computeGitSummary(repos) {
	return {
		total: repos.length,
		failCount: repos.filter((r) => r.mainCi === 'fail').length,
		reviewCount: repos.reduce((sum, r) => sum + (r.reviewCount || 0), 0),
		conflictCount: repos.reduce((sum, r) => sum + (r.conflictCount || 0), 0),
		conflictsUnchecked: repos.reduce((sum, r) => sum + (r.conflictsUnchecked || 0), 0)
	};
}

/**
 * Choisit la version à montrer depuis `GET /repos/{o}/{r}/releases?per_page=10` (ou un objet unique) :
 * - ignore toujours les brouillons (`draft: true`), dedans comme dehors ;
 * - préfère la dernière version stable (`prerelease !== true`) ;
 * - sinon retombe sur la dernière pré-version (`prerelease: true`).
 * @param {any} payload
 * @param {string} owner
 * @param {string} name
 * @returns {GitRepo['release']}
 */
export function pickGitHubRelease(payload, owner, name) {
	const rawList = Array.isArray(payload)
		? payload
		: payload && typeof payload === 'object'
			? [payload]
			: [];
	const candidates = rawList
		.map((item, index) => ({ item, index }))
		.filter(
			({ item }) =>
				item &&
				typeof item === 'object' &&
				item.draft !== true &&
				typeof item.tag_name === 'string' &&
				item.tag_name.trim() !== ''
		);
	if (!candidates.length) return null;
	/** @param {{ item: any, index: number }} entry */
	const timeOf = (entry) => parseTime(entry.item.published_at ?? entry.item.created_at) ?? 0;
	const sorted = [...candidates].sort((a, b) => timeOf(b) - timeOf(a) || a.index - b.index);
	const chosen = sorted.find(({ item }) => item.prerelease !== true)?.item ?? sorted[0].item;
	const tag = cleanText(chosen.tag_name, 60);
	if (!tag) return null;
	return {
		tag,
		publishedAt: parseTime(chosen.published_at ?? chosen.created_at),
		href: githubRepoHref(owner, name, `/releases/tag/${encodeURIComponent(tag)}`),
		prerelease: Boolean(chosen.prerelease)
	};
}

/**
 * Assemble la fiche neutre d'un dépôt à partir des réponses brutes de ses blocs.
 * Fail-closed sur la visibilité : `isPublic` n'est `true` que si `meta.private === false`.
 * @param {{
 *   slug: string,
 *   meta?: any,
 *   metaError?: null | 'not_found' | 'forbidden' | 'unavailable',
 *   release?: any,
 *   mainRuns?: any,
 *   runs?: any,
 *   pulls?: any,
 *   prDetails?: Map<number, { detail?: any, runs?: any }>,
 *   commits?: any,
 *   activity?: GitActivity,
 *   traffic?: GitTraffic | null,
 *   now?: number
 * }} input
 * @returns {GitRepo}
 */
export function mapGitHubRepo({
	slug,
	meta,
	metaError = null,
	release,
	mainRuns: mainRunsPayload,
	runs: runsPayload,
	pulls: pullsPayload,
	prDetails,
	commits: commitsPayload,
	activity,
	traffic = null,
	now = Date.now()
}) {
	const [owner, name] = slug.split('/');
	const isPublic = meta?.private === false;
	const branch = cleanText(meta?.default_branch ?? 'main', 80) || 'main';
	const mappedMainRuns = mapGitHubRuns(mainRunsPayload, owner, name, branch);
	const mappedRecentRuns = mapGitHubRuns(runsPayload, owner, name, branch);
	// Fusionne les runs de la branche principale et les runs récents sans doublon d'ID.
	/** @type {Map<string, GitRun>} */
	const mergedMap = new Map();
	for (const run of [...mappedMainRuns, ...mappedRecentRuns]) {
		if (!mergedMap.has(run.id)) mergedMap.set(run.id, run);
	}
	const allRuns = [...mergedMap.values()].sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
	const mainCi = mainBranchCi(mappedMainRuns.length ? mappedMainRuns : allRuns);
	// Pour l'affichage (≤ 10), garde en priorité les échecs du dernier commit de main + les plus récents.
	const latestMainFails = latestMainWorkflowRuns(
		mappedMainRuns.length ? mappedMainRuns : allRuns
	).filter((r) => r.status === 'fail');
	const displayIds = new Set(latestMainFails.map((r) => r.id));
	const rawDisplayRuns = [
		...latestMainFails,
		...allRuns.filter((r) => !displayIds.has(r.id))
	].slice(0, 15);
	const { prs, prCount, conflictsUnchecked } = mapGitHubPrs(pullsPayload, owner, name, prDetails);
	const commits = mapGitHubCommits(commitsPayload, owner, name, allRuns);
	// Enrichit chaque action avec le message du commit connu si `display_title` manque ou répète le workflow.
	const commitMsgBySha = new Map(
		commits.filter((c) => c.sha && c.message).map((c) => [c.sha, c.message])
	);
	const runs = rawDisplayRuns.map((run) => {
		const truncated = Boolean(run.title && /(?:\u2026|\.\.\.)\s*$/.test(run.title));
		const hasDistinctTitle = Boolean(run.title && run.title !== run.name && !truncated);
		if (hasDistinctTitle) return run;
		const fallback = run.sha ? commitMsgBySha.get(run.sha) : '';
		return fallback ? { ...run, title: fallback } : run;
	});
	const latestAt = commits[0]?.at ?? null;
	const quiet =
		latestAt !== null && now - latestAt > QUIET_MS && mainCi !== 'fail' && prs.length === 0;
	const rawOpenIssues =
		typeof meta?.open_issues_count === 'number' && Number.isFinite(meta.open_issues_count)
			? meta.open_issues_count
			: null;
	// GitHub compte les PR ouvertes dans `open_issues_count` : on les soustrait.
	const openIssues = rawOpenIssues !== null ? Math.max(0, rawOpenIssues - prCount) : null;
	const stars =
		typeof meta?.stargazers_count === 'number' && Number.isFinite(meta.stargazers_count)
			? Math.max(0, Math.round(meta.stargazers_count))
			: null;
	const mappedRelease = pickGitHubRelease(release, owner, name);

	return {
		id: slug,
		owner,
		name,
		href: githubRepoHref(owner, name),
		branch,
		isPublic,
		error: metaError,
		stars,
		openIssues,
		release: mappedRelease,
		mainCi,
		quiet,
		reviewCount: prs.filter((pr) => pr.reviewRequested).length,
		conflictCount: prs.filter((pr) => pr.conflict).length,
		conflictsUnchecked,
		prCount,
		runs,
		prs,
		commits,
		activity: activity ?? { status: 'unloaded', weeks26: [], total12: 0, total26: 0 },
		traffic
	};
}

/**
 * Filtrage SERVEUR pour les visites de l'extérieur :
 * - tout dépôt qui n'est pas explicitement public (`isPublic === true`) disparaît entièrement ;
 * - le trafic ne part jamais de l'extérieur ;
 * - les compteurs et la sélection sont recalculés uniquement sur les dépôts publics restants.
 * @param {GitData | null | undefined} data
 * @returns {GitData | null | undefined}
 */
export function screenGitData(data) {
	if (!data || typeof data !== 'object') return data;
	const publicRepos = (Array.isArray(data.repos) ? data.repos : [])
		.filter((repo) => repo && repo.isPublic === true && !repo.error)
		.map((repo) => ({
			...repo,
			traffic: null
		}));
	const selected = publicRepos.some((r) => r.id === data.selected)
		? data.selected
		: (publicRepos.find(repoNeedsAction)?.id ?? publicRepos[0]?.id ?? null);
	return {
		source: data.source,
		provider: data.provider,
		outside: true,
		selected,
		stale: false,
		staleAt: null,
		rateLimited: false,
		rateResetAt: null,
		note: null,
		repos: publicRepos,
		summary: computeGitSummary(publicRepos)
	};
}

/**
 * Fusionne le relevé parent frais `data` avec :
 * - `openDetail` : relevé frais du dépôt actuellement ouvert en détail (uniquement si issu du même relevé `data`) ;
 * - `staggerSnapshot` : lot étalé d'activité/conflits issu du même relevé `data` (jamais conservé au relevé suivant) ;
 * - `cachedActivity` / `cachedTraffic` : uniquement pour compléter un bloc encore `unloaded`.
 * Hors détail ouvert, les données fraîches priment TOUJOURS (actions, PR, conflits, commits, état de main).
 * @param {GitData | null} data
 * @param {{ id: string, repo: GitRepo, dataRef: GitData } | null} openDetail
 * @param {{ dataRef: GitData, reposById: Record<string, GitRepo> } | null} staggerSnapshot
 * @param {Record<string, GitActivity>} cachedActivity
 * @param {Record<string, GitTraffic | null>} cachedTraffic
 * @returns {GitData | null}
 */
export function mergeGitWidgetData(
	data,
	openDetail,
	staggerSnapshot,
	cachedActivity,
	cachedTraffic
) {
	if (!data) return null;
	const hasStagger = Boolean(staggerSnapshot && staggerSnapshot.dataRef === data);
	const mergedRepos = (data.repos ?? []).map((repo) => {
		if (openDetail && openDetail.id === repo.id && openDetail.dataRef === data) {
			return data.outside ? { ...openDetail.repo, traffic: null } : openDetail.repo;
		}
		const base = (hasStagger && staggerSnapshot?.reposById[repo.id]) || repo;
		const extraAct = cachedActivity[repo.id];
		const activity =
			base.activity?.status === 'unloaded' && extraAct && extraAct.status !== 'unloaded'
				? extraAct
				: base.activity;
		const extraTraffic = cachedTraffic[repo.id];
		const traffic = data.outside
			? null
			: base.traffic?.status === 'unloaded' && extraTraffic && extraTraffic.status !== 'unloaded'
				? extraTraffic
				: base.traffic;
		if (base === repo && activity === base.activity && traffic === base.traffic) return repo;
		return { ...base, activity, traffic };
	});
	return {
		...data,
		repos: mergedRepos,
		summary: computeGitSummary(mergedRepos)
	};
}

/**
 * Alertes Git : uniquement un échec de la dernière action de la branche principale,
 * une seule alerte par dépôt, disparue dès le retour au vert.
 * Les dépôts privés (ou de visibilité inconnue) portent `private: true` pour être filtrés hors LAN.
 * @param {GitData | null | undefined} data
 * @param {import('#lib/sources/common.js').Severity} [severity]
 */
export function gitAlerts(data, severity = 'warning') {
	if (!data || !Array.isArray(data.repos)) return [];
	/** @type {(import('./alerts.js').Alert & { private?: boolean })[]} */
	const alerts = [];
	for (const repo of data.repos) {
		if (!repo || repo.mainCi !== 'fail') continue;
		const latestMainFail =
			latestMainWorkflowRuns(repo.runs).find((run) => run.status === 'fail') ??
			repo.runs
				.filter((run) => run.isMain && run.status === 'fail')
				.sort((a, b) => (b.at ?? 0) - (a.at ?? 0))[0];
		const detail = [
			repo.branch,
			latestMainFail?.name,
			latestMainFail?.sha ? `commit ${latestMainFail.sha}` : null
		]
			.filter(Boolean)
			.join(' · ');
		alerts.push({
			id: `git:${repo.id}`,
			title: t('{repo} : échec sur {branch}', { repo: repo.id, branch: repo.branch }),
			meta: detail || repo.branch,
			severity,
			warn: severity !== 'critical',
			href: latestMainFail?.href ?? repo.href ?? undefined,
			flappy: false,
			...(repo.isPublic === true ? {} : { private: true })
		});
	}
	return alerts;
}
