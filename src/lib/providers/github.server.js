import { t } from '#lib/i18n/t.js';
import { request as defaultRequest } from './http.server.js';
import {
	computeGitSummary,
	mapGitHubActivity,
	mapGitHubRepo,
	mapGitHubTraffic,
	normalizeRepos,
	repoNeedsAction
} from './git.js';

/** Adresse fixe de l'API GitHub : aucun hôte libre pour l'instant (pas de GitHub Enterprise). */
export const GITHUB_API_ORIGIN = 'https://api.github.com';
const GITHUB_TIMEOUT_MS = 8000;
const GITHUB_MAX_BYTES = 2 * 1024 * 1024;
const MAX_PR_DETAILS = 5;

const TTL_AUTH = {
	dynamic: 5 * 60_000, // commits, actions/runs, pulls : 5 min (ETag 304 gratuit)
	meta: 15 * 60_000, // repo, releases/latest : 15 min
	prDetail: 15 * 60_000, // pulls/{n}, check-runs (dépôt regardé seul) : 15 min
	traffic: 15 * 60_000, // views, clones, referrers, paths (dépôt regardé seul) : 15 min
	activity: 60 * 60_000, // stats/commit_activity (dépôt regardé seul) : 1 h
	pending: 2 * 60_000 // HTTP 202 (calcul des stats en cours) : réessai doux après 2 min
};

const TTL_ANON = {
	dynamic: 30 * 60_000, // sans jeton (60 req/h) : rythme ralenti à 30 min
	meta: 60 * 60_000,
	prDetail: 60 * 60_000,
	traffic: 60 * 60_000,
	activity: 60 * 60_000,
	pending: 5 * 60_000
};

/**
 * Lit les en-têtes `Retry-After` et `x-ratelimit-reset` pour calculer l'heure de reprise (ms).
 * @param {Record<string, string | string[] | undefined>} headers
 * @param {number} now
 * @returns {number}
 */
export function parseRateReset(headers, now) {
	const header = (/** @type {string} */ name) => {
		const raw = headers?.[name] ?? headers?.[name.toLowerCase()];
		return Array.isArray(raw) ? raw[0] : raw;
	};
	let until = 0;
	const retryAfter = header('retry-after');
	if (retryAfter) {
		const seconds = Number(retryAfter);
		if (Number.isFinite(seconds) && seconds > 0) {
			until = Math.max(until, now + Math.min(seconds, 7200) * 1000);
		} else {
			const dateMs = Date.parse(retryAfter);
			if (Number.isFinite(dateMs) && dateMs > now) until = Math.max(until, dateMs);
		}
	}
	const reset = Number(header('x-ratelimit-reset'));
	if (Number.isFinite(reset) && reset > 0) {
		const resetMs = reset * 1000;
		if (resetMs > now) until = Math.max(until, resetMs);
	}
	return until || now + 60_000;
}

/**
 * Vérifie si une réponse signale un dépassement de quota GitHub (429, ou 403 avec quota épuisé / Retry-After).
 * @param {number} status
 * @param {Record<string, string | string[] | undefined>} headers
 * @param {string} body
 */
function isRateLimitedResponse(status, headers, body) {
	if (status === 429) return true;
	if (status !== 403) return false;
	const remaining = headers?.['x-ratelimit-remaining'];
	const remVal = Array.isArray(remaining) ? remaining[0] : remaining;
	if (remVal === '0') return true;
	if (headers?.['retry-after']) return true;
	return /rate limit/i.test(body);
}

/**
 * Envoie une requête stricte vers `baseUrl` (en production toujours `https://api.github.com`).
 * - Refuse toute redirection 3xx (autre que 304) : le jeton n'est jamais renvoyé vers un autre hôte.
 * - N'inclut jamais le jeton dans les erreurs ou les retours.
 * @param {{
 *   baseUrl: string,
 *   path: string,
 *   token?: string,
 *   etag?: string,
 *   requestFn: typeof defaultRequest,
 *   timeoutMs?: number,
 *   maxBytes?: number
 * }} params
 */
export async function githubFetch({
	baseUrl,
	path,
	token,
	etag,
	requestFn,
	timeoutMs = GITHUB_TIMEOUT_MS,
	maxBytes = GITHUB_MAX_BYTES
}) {
	/** @type {Record<string, string | string[] | undefined>} */
	const emptyHeaders = {};
	if (!path.startsWith('/')) {
		return {
			ok: false,
			status: 0,
			kind: /** @type {const} */ ('invalid'),
			headers: emptyHeaders,
			data: null
		};
	}
	const allowed = new URL(baseUrl);
	const target = new URL(path, allowed.origin);
	// Sécurité : l'origine exacte doit correspondre (aucune fuite vers un hôte tiers).
	if (
		target.origin !== allowed.origin ||
		(baseUrl === GITHUB_API_ORIGIN && target.hostname !== 'api.github.com')
	) {
		return {
			ok: false,
			status: 0,
			kind: /** @type {const} */ ('invalid'),
			headers: emptyHeaders,
			data: null
		};
	}

	/** @type {Record<string, string>} */
	const headers = {
		Accept: 'application/vnd.github+json',
		'X-GitHub-Api-Version': '2022-11-28',
		'User-Agent': 'Preemdesk'
	};
	if (token) headers.Authorization = `Bearer ${token}`;
	if (etag) headers['If-None-Match'] = etag;

	let response;
	try {
		response = await requestFn(target.href, {
			method: 'GET',
			headers,
			timeoutMs,
			maxBytes
		});
	} catch (error) {
		const code = /** @type {any} */ (error)?.code;
		return {
			ok: false,
			status: 0,
			kind: /** @type {'toobig' | 'timeout' | 'network'} */ (
				code === 'ETOOBIG' ? 'toobig' : code === 'ETIMEDOUT' ? 'timeout' : 'network'
			),
			headers: emptyHeaders,
			data: null
		};
	}

	const { status, body } = response;
	/** @type {Record<string, string | string[] | undefined>} */
	const resHeaders = response.headers ?? emptyHeaders;
	if (status === 304) {
		return {
			ok: true,
			status: 304,
			kind: /** @type {const} */ ('not_modified'),
			headers: resHeaders,
			data: null
		};
	}
	// Jamais de suivi de redirection (risque de fuite du jeton Authorization).
	if (status >= 300 && status < 400) {
		return {
			ok: false,
			status,
			kind: /** @type {const} */ ('redirect'),
			headers: resHeaders,
			data: null
		};
	}
	if (isRateLimitedResponse(status, resHeaders, body)) {
		return {
			ok: false,
			status,
			kind: /** @type {const} */ ('ratelimit'),
			headers: resHeaders,
			data: null
		};
	}
	if (status === 202) {
		return {
			ok: true,
			status: 202,
			kind: /** @type {const} */ ('pending'),
			headers: resHeaders,
			data: null
		};
	}
	if (status === 401) {
		return {
			ok: false,
			status,
			kind: /** @type {const} */ ('unauthorized'),
			headers: resHeaders,
			data: null
		};
	}
	if (status === 403) {
		return {
			ok: false,
			status,
			kind: /** @type {const} */ ('forbidden'),
			headers: resHeaders,
			data: null
		};
	}
	if (status === 404) {
		return {
			ok: false,
			status,
			kind: /** @type {const} */ ('not_found'),
			headers: resHeaders,
			data: null
		};
	}
	if (status === 422) {
		return {
			ok: false,
			status,
			kind: /** @type {const} */ ('unprocessable'),
			headers: resHeaders,
			data: null
		};
	}
	if (status < 200 || status >= 300) {
		return {
			ok: false,
			status,
			kind: /** @type {const} */ ('http_error'),
			headers: resHeaders,
			data: null
		};
	}
	try {
		const data = body ? JSON.parse(body) : null;
		return { ok: true, status, kind: /** @type {const} */ ('ok'), headers: resHeaders, data };
	} catch {
		return {
			ok: false,
			status,
			kind: /** @type {const} */ ('malformed'),
			headers: resHeaders,
			data: null
		};
	}
}

/**
 * Crée un lecteur GitHub REST v3 avec cache serveur, ETag (304), gestion de quota et isolation des pannes par bloc.
 * @param {{ repos?: string[], key?: string, sourceName?: string }} config
 * @param {{
 *   baseUrl?: string,
 *   requestFn?: typeof defaultRequest,
 *   now?: () => number,
 *   timeoutMs?: number,
 *   maxBytes?: number
 * }} [options]
 */
export function createGitHub(config, options = {}) {
	const repos = normalizeRepos(config.repos);
	const token = typeof config.key === 'string' && config.key.trim() ? config.key.trim() : '';
	const hasToken = Boolean(token);
	const sourceName = config.sourceName ?? 'github';
	const baseUrl = options.baseUrl ?? GITHUB_API_ORIGIN;
	const requestFn = options.requestFn ?? defaultRequest;
	const nowFn = options.now ?? Date.now;
	const ttls = hasToken ? TTL_AUTH : TTL_ANON;

	/**
	 * Cache par chemin d'endpoint : garde la valeur, l'ETag, la date de lecture et le type d'état.
	 * @type {Map<string, { at: number, ttl: number, etag?: string, kind: string, data: any }>}
	 */
	const cache = new Map();
	let rateBlockedUntil = 0;
	let authFailed = false;
	/** @type {string | null} */
	let lastSelected = null;

	/**
	 * Lit un endpoint avec cache serveur + ETag (304) + pause globale en cas de limite de débit.
	 * @param {string} path
	 * @param {number} ttl
	 * @param {{ cacheErrors?: Set<string> }} [opts]
	 */
	async function cachedGet(path, ttl, opts = {}) {
		const now = nowFn();
		const entry = cache.get(path);
		if (entry && now - entry.at < entry.ttl) {
			return { kind: entry.kind, data: entry.data, fromCache: true };
		}
		if (now < rateBlockedUntil) {
			return entry
				? { kind: entry.kind, data: entry.data, fromCache: true }
				: { kind: 'ratelimit', data: null, fromCache: false };
		}

		const res = await githubFetch({
			baseUrl,
			path,
			token,
			etag: entry?.etag,
			requestFn,
			timeoutMs: options.timeoutMs,
			maxBytes: options.maxBytes
		});

		const rawEtag = res.headers?.etag;
		const nextEtag =
			typeof rawEtag === 'string' ? rawEtag : Array.isArray(rawEtag) ? rawEtag[0] : entry?.etag;

		if (res.kind === 'ratelimit') {
			rateBlockedUntil = Math.max(rateBlockedUntil, parseRateReset(res.headers, now));
			return entry
				? { kind: entry.kind, data: entry.data, fromCache: true }
				: { kind: 'ratelimit', data: null, fromCache: false };
		}
		if (res.kind === 'unauthorized') {
			authFailed = true;
		} else if (res.ok) {
			authFailed = false;
		}

		if (res.kind === 'not_modified' && entry) {
			entry.at = now;
			entry.ttl = ttl;
			if (nextEtag) entry.etag = nextEtag;
			return { kind: entry.kind, data: entry.data, fromCache: true };
		}
		if (res.kind === 'ok') {
			const stored = { at: now, ttl, etag: nextEtag, kind: 'ok', data: res.data };
			cache.set(path, stored);
			return { kind: 'ok', data: res.data, fromCache: false };
		}
		if (res.kind === 'pending') {
			const stored = { at: now, ttl: ttls.pending, etag: nextEtag, kind: 'pending', data: null };
			cache.set(path, stored);
			return { kind: 'pending', data: null, fromCache: false };
		}
		if (opts.cacheErrors?.has(res.kind)) {
			const stored = { at: now, ttl, etag: nextEtag, kind: res.kind, data: null };
			cache.set(path, stored);
		}
		return { kind: res.kind, data: null, fromCache: false };
	}

	/**
	 * Lit les blocs communs d'un dépôt (métadonnées, dernière version, commits, actions, liste des PR).
	 * @param {string} slug
	 */
	async function readBase(slug) {
		const prefix = `/repos/${slug}`;
		const metaRes = await cachedGet(prefix, ttls.meta, {
			cacheErrors: new Set(['not_found', 'forbidden'])
		});
		if (metaRes.kind !== 'ok' || !metaRes.data || typeof metaRes.data !== 'object') {
			const metaError =
				metaRes.kind === 'not_found'
					? /** @type {const} */ ('not_found')
					: metaRes.kind === 'forbidden' || metaRes.kind === 'unauthorized'
						? /** @type {const} */ ('forbidden')
						: /** @type {const} */ ('unavailable');
			return {
				slug,
				meta: null,
				metaError,
				release: null,
				commits: null,
				runs: null,
				pulls: null
			};
		}
		const branch = String(metaRes.data.default_branch ?? 'main');
		const [releaseRes, commitsRes, runsRes, pullsRes] = await Promise.all([
			cachedGet(`${prefix}/releases/latest`, ttls.meta, { cacheErrors: new Set(['not_found']) }),
			cachedGet(`${prefix}/commits?sha=${encodeURIComponent(branch)}&per_page=4`, ttls.dynamic),
			cachedGet(`${prefix}/actions/runs?per_page=10`, ttls.dynamic, {
				cacheErrors: new Set(['not_found', 'forbidden'])
			}),
			cachedGet(`${prefix}/pulls?state=open&per_page=30`, ttls.dynamic, {
				cacheErrors: new Set(['not_found', 'forbidden'])
			})
		]);
		return {
			slug,
			meta: metaRes.data,
			metaError: null,
			release: releaseRes.kind === 'ok' ? releaseRes.data : null,
			commits: commitsRes.kind === 'ok' ? commitsRes.data : null,
			runs: runsRes.kind === 'ok' ? runsRes.data : null,
			pulls: pullsRes.kind === 'ok' ? pullsRes.data : null
		};
	}

	/**
	 * Lit les détails coûteux uniquement pour le dépôt regardé : détail + checks des PR, activité (1 h) et trafic (15 min).
	 * @param {string} slug
	 * @param {any} pullsPayload
	 * @param {{ fetchDetail: boolean }} opts
	 */
	async function readDetail(slug, pullsPayload, { fetchDetail }) {
		const prefix = `/repos/${slug}`;
		/** @type {Map<number, { detail?: any, checks?: any }>} */
		const prDetails = new Map();
		const pulls = Array.isArray(pullsPayload) ? pullsPayload.slice(0, MAX_PR_DETAILS) : [];

		// Détail PR + checks : lus sur le dépôt regardé (avec jeton), sinon servis depuis le cache s'ils y sont déjà.
		if (hasToken && pulls.length) {
			await Promise.all(
				pulls.map(async (pr) => {
					const num = Number(pr?.number);
					if (!Number.isInteger(num) || num <= 0) return;
					const detailPath = `${prefix}/pulls/${num}`;
					const sha =
						typeof pr?.head?.sha === 'string' && /^[0-9a-f]{7,40}$/i.test(pr.head.sha)
							? pr.head.sha
							: '';
					const checksPath = sha ? `${prefix}/commits/${sha}/check-runs` : '';
					const [dRes, cRes] = await Promise.all([
						fetchDetail
							? cachedGet(detailPath, ttls.prDetail)
							: Promise.resolve(cache.get(detailPath) ?? null),
						checksPath
							? fetchDetail
								? cachedGet(checksPath, ttls.prDetail, {
										cacheErrors: new Set(['forbidden', 'not_found'])
									})
								: Promise.resolve(cache.get(checksPath) ?? null)
							: Promise.resolve(null)
					]);
					if (dRes?.kind === 'ok' || cRes?.kind === 'ok') {
						prDetails.set(num, {
							detail: dRes?.kind === 'ok' ? dRes.data : undefined,
							checks: cRes?.kind === 'ok' ? cRes.data : undefined
						});
					}
				})
			);
		}

		// Activité commits (cache 1 h) : lue pour le dépôt regardé, sinon reprise du cache.
		const actPath = `${prefix}/stats/commit_activity`;
		const actRes = fetchDetail
			? await cachedGet(actPath, ttls.activity, {
					cacheErrors: new Set(['unprocessable', 'not_found', 'forbidden'])
				})
			: cache.get(actPath);
		/** @type {import('./git.js').GitActivity} */
		const activity = !actRes
			? { status: 'unloaded', weeks26: [], total12: 0, total26: 0 }
			: actRes.kind === 'ok'
				? mapGitHubActivity(actRes.data)
				: actRes.kind === 'pending'
					? { status: 'pending', weeks26: [], total12: 0, total26: 0 }
					: { status: 'unavailable', weeks26: [], total12: 0, total26: 0 };

		// Trafic 14 j (cache 15 min) : exige un jeton + droit Administration: read.
		/** @type {import('./git.js').GitTraffic | null} */
		let traffic = null;
		if (!hasToken) {
			traffic = {
				status: 'forbidden',
				noToken: true,
				viewsTotal: 0,
				viewsUniques: 0,
				clonesTotal: 0,
				clonesUniques: 0,
				days: [],
				referrers: [],
				paths: []
			};
		} else {
			const viewsPath = `${prefix}/traffic/views?per=day`;
			const clonesPath = `${prefix}/traffic/clones?per=day`;
			const refsPath = `${prefix}/traffic/popular/referrers`;
			const pathsPath = `${prefix}/traffic/popular/paths`;

			const viewsRes = fetchDetail
				? await cachedGet(viewsPath, ttls.traffic, {
						cacheErrors: new Set(['forbidden', 'not_found'])
					})
				: cache.get(viewsPath);

			if (!viewsRes) {
				traffic = {
					status: 'unloaded',
					viewsTotal: 0,
					viewsUniques: 0,
					clonesTotal: 0,
					clonesUniques: 0,
					days: [],
					referrers: [],
					paths: []
				};
			} else if (viewsRes.kind === 'forbidden' || viewsRes.kind === 'unauthorized') {
				traffic = {
					status: 'forbidden',
					viewsTotal: 0,
					viewsUniques: 0,
					clonesTotal: 0,
					clonesUniques: 0,
					days: [],
					referrers: [],
					paths: []
				};
			} else if (viewsRes.kind === 'ok') {
				const [clonesRes, refsRes, pathsRes] = await Promise.all([
					fetchDetail
						? cachedGet(clonesPath, ttls.traffic, { cacheErrors: new Set(['forbidden']) })
						: Promise.resolve(cache.get(clonesPath) ?? null),
					fetchDetail
						? cachedGet(refsPath, ttls.traffic, { cacheErrors: new Set(['forbidden']) })
						: Promise.resolve(cache.get(refsPath) ?? null),
					fetchDetail
						? cachedGet(pathsPath, ttls.traffic, { cacheErrors: new Set(['forbidden']) })
						: Promise.resolve(cache.get(pathsPath) ?? null)
				]);
				traffic = mapGitHubTraffic({
					views: viewsRes.data,
					clones: clonesRes?.kind === 'ok' ? clonesRes.data : null,
					referrers: refsRes?.kind === 'ok' ? refsRes.data : null,
					paths: pathsRes?.kind === 'ok' ? pathsRes.data : null
				});
			} else {
				traffic = {
					status: 'unavailable',
					viewsTotal: 0,
					viewsUniques: 0,
					clonesTotal: 0,
					clonesUniques: 0,
					days: [],
					referrers: [],
					paths: []
				};
			}
		}

		return { prDetails, activity, traffic };
	}

	/**
	 * Lit les dépôts configurés ; charge le détail (PR, activité, trafic) uniquement pour `selectedRepo`.
	 * @param {{ repo?: string | null }} [opts]
	 * @returns {Promise<import('./git.js').GitData>}
	 */
	async function read(opts = {}) {
		const now = nowFn();
		if (!repos.length) {
			return {
				source: sourceName,
				provider: 'github',
				authenticated: hasToken,
				selected: null,
				rateLimited: false,
				rateResetAt: null,
				note: null,
				repos: [],
				summary: computeGitSummary([])
			};
		}

		const bases = await Promise.all(repos.map((slug) => readBase(slug)));

		// Pré-sélectionne le dépôt demandé (validé dans la liste configurée), sinon le dernier regardé, sinon le premier qui demande une action.
		const requested = typeof opts.repo === 'string' && repos.includes(opts.repo) ? opts.repo : null;
		const prelim = bases.map((b) => mapGitHubRepo({ ...b, now }));
		const selected =
			requested ??
			(lastSelected && repos.includes(lastSelected) ? lastSelected : null) ??
			prelim.find(repoNeedsAction)?.id ??
			repos[0];
		lastSelected = selected;

		const details = await Promise.all(
			bases.map((b) =>
				b.metaError
					? Promise.resolve({
							prDetails: new Map(),
							activity: /** @type {import('./git.js').GitActivity} */ ({
								status: 'unavailable',
								weeks26: [],
								total12: 0,
								total26: 0
							}),
							traffic: null
						})
					: readDetail(b.slug, b.pulls, { fetchDetail: b.slug === selected })
			)
		);

		const mapped = bases.map((b, i) =>
			mapGitHubRepo({
				...b,
				prDetails: details[i].prDetails,
				activity: details[i].activity,
				traffic: details[i].traffic,
				now
			})
		);

		const rateLimited = nowFn() < rateBlockedUntil;
		const note = authFailed
			? t('Jeton GitHub refusé (HTTP 401). Vérifie la clé dans les réglages.')
			: rateLimited
				? t('Limite GitHub atteinte : reprise automatique après réinitialisation du quota.')
				: !hasToken
					? t('Sans jeton : 60 req/h sur api.github.com, rythme ralenti.')
					: null;

		return {
			source: sourceName,
			provider: 'github',
			authenticated: hasToken,
			selected,
			rateLimited,
			rateResetAt: rateLimited ? rateBlockedUntil : null,
			note,
			repos: mapped,
			summary: computeGitSummary(mapped)
		};
	}

	return {
		read,
		forget() {
			cache.clear();
		}
	};
}
