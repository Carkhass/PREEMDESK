import { t } from '#lib/i18n/t.js';
import { request as defaultRequest } from './http.server.js';
import {
	computeGitSummary,
	mapGitHubActivity,
	mapGitHubRepo,
	mapGitHubTraffic,
	normalizeRepos,
	parseTime,
	repoNeedsAction,
	screenGitData
} from './git.js';

/** Adresse fixe de l'API GitHub : aucun hôte libre pour l'instant (pas de GitHub Enterprise). */
export const GITHUB_API_ORIGIN = 'https://api.github.com';
const GITHUB_TIMEOUT_MS = 8000;
const GITHUB_MAX_BYTES = 2 * 1024 * 1024;
/** Nombre maximal de PR ouvertes les plus récentes dont le détail (conflits + Actions) est lu pour le dépôt ouvert. */
export const MAX_PR_DETAILS = 5;
/** Nombre maximal de PR ouvertes les plus récentes dont `/pulls/{n}` seul (conflits) est lu en vue d'ensemble (avec jeton). */
export const OVERVIEW_PR_CONFLICT_LIMIT = 3;
/** Étalement minimal entre deux lots de lecture des conflits PR en vue d'ensemble. */
export const CONFLICT_STAGGER_GAP_MS = 4_000;
const CONFLICT_BATCH_REPOS = 4;
const HOUR_MS = 60 * 60_000;
/** Budget maximal sans jeton (60 req/h côté GitHub ; plafond local à 48 pour rester <= 48 req/h). */
const ANON_MAX_PER_HOUR = 48;
/** Créneaux réservés aux lectures de base (commits, état de main, meta) sans jeton : l'activité cède toujours la place. */
const ANON_BASE_RESERVE = 6;
/** Étalement minimal entre deux lots de lecture `/stats/commit_activity` en vue d'ensemble (pas de rafale au démarrage). */
export const ACTIVITY_STAGGER_GAP_MS = 20_000;
/** Avec jeton : 2 dépôts toutes les 4 s au premier chargement (6 dépôts chargés en ~8 s). */
export const ACTIVITY_STAGGER_GAP_AUTH_MS = 4_000;
const ACTIVITY_BATCH_AUTH = 2;
const ACTIVITY_BATCH_ANON = 1;

const TTL_AUTH = {
	dynamic: 5 * 60_000, // commits, actions/runs (main + récents), pulls : 5 min (ETag 304 gratuit)
	meta: 15 * 60_000, // repo, releases?per_page=10 : 15 min
	prDetail: 15 * 60_000, // pulls/{n}, actions/runs?head_sha= (dépôt regardé seul) : 15 min
	traffic: 15 * 60_000, // views, clones, referrers, paths (dépôt regardé seul) : 15 min
	activity: 60 * 60_000, // stats/commit_activity (dépôt regardé seul) : 1 h
	pending: 2 * 60_000 // HTTP 202 (calcul des stats en cours) : réessai doux après 2 min
};

/**
 * Libellé du pied de carte sans jeton : rythme réel calculé depuis `anonTtlsFor` (jamais la limite GitHub).
 * @param {number} dynamicMs
 */
export function anonNoteFor(dynamicMs) {
	const mins = Math.max(1, Math.round(dynamicMs / 60_000));
	if (mins < 60) {
		return t('Sans jeton : relevé toutes les {n} min', { n: mins });
	}
	if (mins % 60 === 0) {
		const hours = mins / 60;
		return hours === 1
			? t('Sans jeton : relevé toutes les heures')
			: t('Sans jeton : relevé toutes les {n} h', { n: hours });
	}
	const h = Math.floor(mins / 60);
	const m = String(mins % 60).padStart(2, '0');
	return t('Sans jeton : relevé toutes les {h} h {m}', { h, m });
}

/**
 * Calcule des TTL adaptés au nombre de dépôts sans jeton pour rester strictement sous 50 req/h,
 * lectures du dépôt regardé (activité) comprises.
 * @param {number} repoCount
 */
export function anonTtlsFor(repoCount) {
	const n = Math.max(1, repoCount);
	if (n <= 1) {
		return {
			dynamic: 15 * 60_000,
			meta: 60 * 60_000,
			prDetail: 60 * 60_000,
			traffic: 60 * 60_000,
			activity: 60 * 60_000,
			pending: 5 * 60_000
		};
	}
	if (n <= 4) {
		return {
			dynamic: 30 * 60_000,
			meta: 60 * 60_000,
			prDetail: 60 * 60_000,
			traffic: 60 * 60_000,
			activity: 60 * 60_000,
			pending: 5 * 60_000
		};
	}
	// Au-delà de 4 dépôts : chaque cycle sans jeton lit 5 endpoints/dépôt (meta, release, commits, main runs, pulls)
	// + 1 activité. On allonge les TTL proportionnellement à N et le garde-fou horaire (48 req/h) borne la pointe.
	const scale = Math.ceil((n * 5) / 40);
	const dynamic = Math.max(65 * 60_000, scale * 65 * 60_000);
	const meta = Math.max(120 * 60_000, scale * 120 * 60_000);
	return {
		dynamic,
		meta,
		prDetail: meta,
		traffic: meta,
		activity: meta,
		pending: 10 * 60_000
	};
}

/**
 * Erreurs passagères : on conserve la dernière bonne valeur en cache (`stale: true`) avec un
 * backoff exponentiel (1 min → 2 → 4 → 8 → 15 min) pour éviter toute fausse fin de panne ou rafale.
 */
const TRANSIENT_KINDS = new Set(['network', 'timeout', 'http_error', 'toobig', 'malformed']);

/**
 * Attente croissante sur erreur : 1 min, 2 min, 4 min, 8 min, plafonnée à 15 min.
 * @param {number} failures
 */
export function errorBackoffMs(failures) {
	const exp = Math.max(0, Math.min(4, failures - 1));
	return Math.min(15 * 60_000, 60_000 * 2 ** exp);
}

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
			headers: emptyHeaders,
			data: null
		};
	}
}

/**
 * Crée un lecteur GitHub REST v3 avec :
 * - cache serveur + ETag (304) + déduplication des requêtes simultanées (`inFlight`) ;
 * - rétention des dernières bonnes données sur erreur passagère (`stale: true`, backoff 1→15 min) ;
 * - éviction immédiate des données privées sur vrai 401/403/404 sur les métadonnées ;
 * - 1 seul essai 401 pour toute la source avec backoff exponentiel ;
 * - budget horaire borné sous 50 req/h sans jeton (1 à 20 dépôts).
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
	const ttls = hasToken ? TTL_AUTH : anonTtlsFor(repos.length);

	/**
	 * Cache par chemin d'endpoint.
	 * @typedef {{
	 *   at: number,
	 *   ttl: number,
	 *   etag?: string,
	 *   kind: string,
	 *   data: any,
	 *   goodData?: any,
	 *   goodAt?: number,
	 *   failures: number,
	 *   stale: boolean
	 * }} CacheEntry
	 * @type {Map<string, CacheEntry>}
	 */
	const cache = new Map();
	/** Requêtes en vol par chemin : deux appels simultanés (carte + alertes) partagent une seule requête. @type {Map<string, Promise<{ kind: string, data: any, stale: boolean, staleAt?: number | null, fromCache: boolean }>>} */
	const inFlight = new Map();
	/** Horodatages des appels anonymes de la dernière heure glissante. @type {number[]} */
	let anonCallTimes = [];
	let anonBudgetHit = false;
	let activityBudgetSkipped = false;
	/** Horodatage du dernier lot étalé d'activité en vue d'ensemble (séparé LAN / hors LAN pour éviter toute influence croisée). */
	let lastLanOverviewActivityAt = -Infinity;
	let lastOutOverviewActivityAt = -Infinity;
	/** Horodatage du dernier lot étalé de conflits PR en vue d'ensemble (séparé LAN / hors LAN). */
	let lastLanConflictAt = -Infinity;
	let lastOutConflictAt = -Infinity;

	let rateBlockedUntil = 0;
	let authFailed = false;
	let authVerified = !hasToken;
	let authFailures = 0;
	let authBlockedUntil = 0;
	/** @type {Promise<void> | null} */
	let authProbeInFlight = null;

	/** Évince du cache les entrées liées à un dépôt (ex. vrai 404/401/403 sur ses métadonnées), ETag compris. @param {string} slug */
	function evictRepoCache(slug) {
		const prefix = `/repos/${slug}`;
		for (const key of [...cache.keys()]) {
			if (key === prefix || key.startsWith(`${prefix}/`)) {
				cache.delete(key);
			}
		}
	}

	/** Évince du cache toutes les données de dépôts non publics lors d'un 401 (jeton révoqué/refusé). */
	function evictPrivateOnUnauthorized() {
		for (const slug of repos) {
			const metaEntry = cache.get(`/repos/${slug}`);
			if (!metaEntry || metaEntry.goodData?.private !== false) {
				evictRepoCache(slug);
			}
		}
	}

	/** @param {number} now */
	function anonBudgetRemaining(now) {
		if (hasToken) return Infinity;
		anonCallTimes = anonCallTimes.filter((ts) => now - ts < HOUR_MS);
		return Math.max(0, ANON_MAX_PER_HOUR - anonCallTimes.length);
	}

	/** @param {number} now */
	function anonBudgetAvailable(now) {
		return anonBudgetRemaining(now) > 0;
	}

	/** Indique si le cache a encore une entrée fraîche pour `path`. @param {string} path @param {number} now */
	function isFreshInCache(path, now) {
		const entry = cache.get(path);
		return Boolean(entry && now - entry.at < entry.ttl);
	}

	/**
	 * Lit un endpoint avec cache serveur, ETag 304, déduplication in-flight, backoff exponentiel
	 * sur toutes les erreurs et rétention `stale` sur erreur passagère.
	 * @param {string} path
	 * @param {number} ttl
	 * @param {{ cacheErrors?: Set<string>, isMeta?: boolean, slug?: string }} [opts]
	 * @returns {Promise<{ kind: string, data: any, stale: boolean, staleAt?: number | null, fromCache: boolean }>}
	 */
	async function cachedGet(path, ttl, opts = {}) {
		const now = nowFn();
		const entry = cache.get(path);
		if (entry && now - entry.at < entry.ttl) {
			if (entry.stale && entry.goodData !== undefined) {
				return {
					kind: 'ok',
					data: entry.goodData,
					stale: true,
					staleAt: entry.goodAt ?? null,
					fromCache: true
				};
			}
			return { kind: entry.kind, data: entry.data, stale: false, fromCache: true };
		}

		// Pause globale après 401 : aucun appel réseau avant la fin du backoff.
		if (hasToken && now < authBlockedUntil) {
			return { kind: 'unauthorized', data: null, stale: false, fromCache: true };
		}

		// Pause globale sur limite de débit GitHub (429 / Retry-After / x-ratelimit-reset).
		if (now < rateBlockedUntil) {
			if (entry?.goodData !== undefined) {
				return {
					kind: 'ok',
					data: entry.goodData,
					stale: true,
					staleAt: entry.goodAt ?? null,
					fromCache: true
				};
			}
			return { kind: 'ratelimit', data: null, stale: false, fromCache: true };
		}

		// Garde-fou horaire sans jeton : reste strictement sous 50 req/h même avec 20 dépôts.
		if (!anonBudgetAvailable(now)) {
			anonBudgetHit = true;
			if (entry?.goodData !== undefined) {
				return {
					kind: 'ok',
					data: entry.goodData,
					stale: true,
					staleAt: entry.goodAt ?? null,
					fromCache: true
				};
			}
			return { kind: 'budget', data: null, stale: false, fromCache: true };
		}

		// Déduplication des appels simultanés vers le même chemin (ex. carte + alertes).
		const pending = inFlight.get(path);
		if (pending) return pending;

		const job = (async () => {
			if (!hasToken) {
				anonCallTimes.push(nowFn());
			}
			const hasGoodData = entry?.goodData !== undefined;
			const res = await githubFetch({
				baseUrl,
				path,
				token,
				etag: hasGoodData ? entry.etag : undefined,
				requestFn,
				timeoutMs: options.timeoutMs,
				maxBytes: options.maxBytes
			});

			const finishedAt = nowFn();
			const rawEtag = res.headers?.etag;
			const resEtag =
				typeof rawEtag === 'string' ? rawEtag : Array.isArray(rawEtag) ? rawEtag[0] : undefined;

			if (res.kind === 'ratelimit') {
				rateBlockedUntil = Math.max(rateBlockedUntil, parseRateReset(res.headers, finishedAt));
				if (hasGoodData) {
					cache.set(path, {
						...entry,
						at: finishedAt,
						ttl: Math.max(60_000, rateBlockedUntil - finishedAt),
						stale: true
					});
					return {
						kind: 'ok',
						data: entry.goodData,
						stale: true,
						staleAt: entry.goodAt ?? null,
						fromCache: true
					};
				}
				return { kind: 'ratelimit', data: null, stale: false, fromCache: false };
			}

			if (res.kind === 'unauthorized') {
				authFailed = true;
				authVerified = false;
				authFailures += 1;
				const waitMs = errorBackoffMs(authFailures);
				authBlockedUntil = finishedAt + waitMs;
				evictPrivateOnUnauthorized();
				cache.set(path, {
					at: finishedAt,
					ttl: waitMs,
					kind: 'unauthorized',
					data: null,
					failures: authFailures,
					stale: false
				});
				return { kind: 'unauthorized', data: null, stale: false, fromCache: false };
			}

			if (res.kind === 'not_modified' && hasGoodData) {
				if (hasToken) {
					authFailed = false;
					authVerified = true;
					authFailures = 0;
				}
				const refreshed = {
					...entry,
					at: finishedAt,
					ttl,
					etag: resEtag ?? entry.etag,
					kind: 'ok',
					data: entry.goodData,
					goodAt: finishedAt,
					failures: 0,
					stale: false
				};
				cache.set(path, refreshed);
				return { kind: 'ok', data: entry.goodData, stale: false, fromCache: true };
			}

			if (res.kind === 'ok') {
				if (hasToken) {
					authFailed = false;
					authVerified = true;
					authFailures = 0;
				}
				const stored = {
					at: finishedAt,
					ttl,
					etag: resEtag,
					kind: 'ok',
					data: res.data,
					goodData: res.data,
					goodAt: finishedAt,
					failures: 0,
					stale: false
				};
				cache.set(path, stored);
				return { kind: 'ok', data: res.data, stale: false, fromCache: false };
			}

			if (res.kind === 'pending') {
				const stored = {
					at: finishedAt,
					ttl: ttls.pending,
					etag: hasGoodData ? entry.etag : undefined,
					kind: 'pending',
					data: null,
					goodData: hasGoodData ? entry.goodData : undefined,
					goodAt: hasGoodData ? entry.goodAt : undefined,
					failures: 0,
					stale: false
				};
				cache.set(path, stored);
				return { kind: 'pending', data: null, stale: false, fromCache: false };
			}

			// Erreur passagère (réseau, délai, 5xx, JSON mal formé, réponse trop lourde) :
			// garde la dernière bonne valeur en cache (`stale: true`) + backoff exponentiel 1 → 15 min.
			if (TRANSIENT_KINDS.has(res.kind)) {
				const failures = (entry?.failures ?? 0) + 1;
				const waitMs = errorBackoffMs(failures);
				if (hasGoodData) {
					cache.set(path, {
						...entry,
						at: finishedAt,
						ttl: waitMs,
						failures,
						stale: true
					});
					return {
						kind: 'ok',
						data: entry.goodData,
						stale: true,
						staleAt: entry.goodAt ?? null,
						fromCache: true
					};
				}
				cache.set(path, {
					at: finishedAt,
					ttl: waitMs,
					kind: res.kind,
					data: null,
					failures,
					stale: false
				});
				return { kind: res.kind, data: null, stale: false, fromCache: false };
			}

			// Vrai 404 ou 403 sur les métadonnées d'un dépôt : évince toute donnée privée précédente (ETag compris).
			if (opts.isMeta && opts.slug && (res.kind === 'not_found' || res.kind === 'forbidden')) {
				evictRepoCache(opts.slug);
			}

			// Toutes les autres erreurs (403, 404, 422, redirect, invalid) sont mises en cache sans ETag pour éviter toute rafale ou 304 orphelin.
			const failures = (entry?.failures ?? 0) + 1;
			const waitMs = opts.cacheErrors?.has(res.kind) ? ttl : errorBackoffMs(failures);
			cache.set(path, {
				at: finishedAt,
				ttl: waitMs,
				kind: res.kind,
				data: null,
				failures,
				stale: false
			});
			return { kind: res.kind, data: null, stale: false, fromCache: false };
		})();

		inFlight.set(path, job);
		try {
			return await job;
		} finally {
			inFlight.delete(path);
		}
	}

	/**
	 * Lit les blocs communs d'un dépôt (métadonnées, dernière version, commits, actions de main, liste des PR).
	 * Hors LAN (`outside: true`), un dépôt déjà connu non public ne déclenche AUCUNE requête supplémentaire ;
	 * à froid, dès que `meta.private !== false`, la lecture s'arrête immédiatement sans lire ses commits ni ses actions.
	 * @param {string} slug
	 * @param {{ outside?: boolean }} [opts]
	 */
	async function readBase(slug, opts = {}) {
		const outside = Boolean(opts.outside);
		const prefix = `/repos/${slug}`;

		// Hors LAN : un dépôt déjà identifié comme privé/inconnu ne déclenche aucune requête supplémentaire.
		if (outside) {
			const existingMeta = cache.get(prefix);
			if (existingMeta && existingMeta.goodData?.private !== false) {
				return {
					slug,
					meta: existingMeta.goodData ?? null,
					metaError: existingMeta.goodData ? null : /** @type {const} */ ('unavailable'),
					stale: false,
					staleAt: null,
					release: null,
					commits: null,
					mainRuns: null,
					runs: null,
					pulls: null
				};
			}
		}

		const metaRes = await cachedGet(prefix, ttls.meta, {
			cacheErrors: new Set(['not_found', 'forbidden']),
			isMeta: true,
			slug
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
				stale: false,
				staleAt: null,
				release: null,
				commits: null,
				mainRuns: null,
				runs: null,
				pulls: null
			};
		}

		// Hors LAN : dès que le dépôt n'est pas explicitement public, on s'arrête là (0 lecture de commits/PR/actions).
		if (outside && metaRes.data.private !== false) {
			return {
				slug,
				meta: metaRes.data,
				metaError: null,
				stale: false,
				staleAt: null,
				release: null,
				commits: null,
				mainRuns: null,
				runs: null,
				pulls: null
			};
		}

		const branch = String(metaRes.data.default_branch ?? 'main');
		const mainRunsPath = `${prefix}/actions/runs?branch=${encodeURIComponent(branch)}&per_page=20`;
		const [mainRunsRes, commitsRes, pullsRes, releaseRes] = await Promise.all([
			cachedGet(mainRunsPath, ttls.dynamic, { cacheErrors: new Set(['not_found', 'forbidden']) }),
			cachedGet(`${prefix}/commits?sha=${encodeURIComponent(branch)}&per_page=15`, ttls.dynamic),
			cachedGet(`${prefix}/pulls?state=open&per_page=30`, ttls.dynamic, {
				cacheErrors: new Set(['not_found', 'forbidden'])
			}),
			cachedGet(`${prefix}/releases?per_page=10`, ttls.meta, {
				cacheErrors: new Set(['not_found'])
			})
		]);
		const anyStale = Boolean(
			metaRes.stale || mainRunsRes.stale || commitsRes.stale || pullsRes.stale || releaseRes.stale
		);
		const staleDates = [
			metaRes.staleAt,
			mainRunsRes.staleAt,
			commitsRes.staleAt,
			pullsRes.staleAt,
			releaseRes.staleAt
		].filter((v) => typeof v === 'number');
		return {
			slug,
			meta: metaRes.data,
			metaError: null,
			stale: anyStale,
			staleAt: staleDates.length ? Math.min(...staleDates) : null,
			release: releaseRes.kind === 'ok' ? releaseRes.data : null,
			commits: commitsRes.kind === 'ok' ? commitsRes.data : null,
			mainRuns: mainRunsRes.kind === 'ok' ? mainRunsRes.data : null,
			runs: null,
			pulls: pullsRes.kind === 'ok' ? pullsRes.data : null
		};
	}

	/**
	 * Lit les détails coûteux uniquement pour le dépôt ouvert :
	 * - actions toutes branches (`/actions/runs?per_page=10`, avec jeton) ;
	 * - détail PR + actions de la PR (`/pulls/{n}` + `/actions/runs?head_sha=…`), bornés aux
	 *   `MAX_PR_DETAILS` PR ouvertes les plus récentes (`updated_at` décroissant, avec jeton) ;
	 * - trafic 14 j (jamais lu hors LAN) ;
	 * - activité 1 h : lue si `fetchActivity` est vrai (dépôt ouvert ou lot étalé de vue d'ensemble),
	 *   en réservant toujours `ANON_BASE_RESERVE` créneaux sans jeton pour commits et `main`.
	 * @param {string} slug
	 * @param {any} pullsPayload
	 * @param {{ fetchDetail: boolean, fetchConflicts?: boolean, fetchActivity: boolean, skipTraffic?: boolean }} opts
	 */
	async function readDetail(
		slug,
		pullsPayload,
		{ fetchDetail, fetchConflicts = false, fetchActivity, skipTraffic = false }
	) {
		const prefix = `/repos/${slug}`;
		/** @type {Map<number, { detail?: any, runs?: any }>} */
		const prDetails = new Map();
		// Trie les PR ouvertes par `updated_at` décroissant et borne les lectures aux 5 plus récentes.
		const pulls = Array.isArray(pullsPayload)
			? [...pullsPayload]
					.sort(
						(a, b) =>
							(parseTime(b?.updated_at ?? b?.created_at) ?? 0) -
							(parseTime(a?.updated_at ?? a?.created_at) ?? 0)
					)
					.slice(0, MAX_PR_DETAILS)
			: [];
		let stale = false;
		/** @type {number | null} */
		let staleAt = null;

		/** @param {string} path */
		const fromCacheOnly = (path) => {
			const e = cache.get(path);
			if (!e) return null;
			if (e.stale && e.goodData !== undefined) {
				return { kind: 'ok', data: e.goodData, stale: true, staleAt: e.goodAt ?? null };
			}
			return { kind: e.kind, data: e.data, stale: false, staleAt: null };
		};

		// Actions toutes branches : uniquement pour le dépôt ouvert (la vue d'ensemble n'a besoin que de main).
		const recentRunsPath = `${prefix}/actions/runs?per_page=10`;
		const recentRunsRes = hasToken
			? fetchDetail
				? await cachedGet(recentRunsPath, ttls.dynamic, {
						cacheErrors: new Set(['not_found', 'forbidden'])
					})
				: fromCacheOnly(recentRunsPath)
			: null;
		if (recentRunsRes?.stale) {
			stale = true;
			if (recentRunsRes.staleAt) {
				staleAt =
					staleAt === null ? recentRunsRes.staleAt : Math.min(staleAt, recentRunsRes.staleAt);
			}
		}
		const recentRuns = recentRunsRes?.kind === 'ok' ? recentRunsRes.data : null;

		// Détail PR + état Actions de la PR via `/actions/runs?head_sha=…` (droit Actions: read, jamais Checks).
		// En vue d'ensemble (avec jeton), seul `/pulls/{n}` (conflits) des `OVERVIEW_PR_CONFLICT_LIMIT` PR
		// les plus récentes est lu toutes les 15 min de façon étalée — jamais les actions par PR.
		if (hasToken && pulls.length) {
			await Promise.all(
				pulls.map(async (pr, idx) => {
					const num = Number(pr?.number);
					if (!Number.isInteger(num) || num <= 0) return;
					const detailPath = `${prefix}/pulls/${num}`;
					const sha =
						typeof pr?.head?.sha === 'string' && /^[0-9a-f]{7,40}$/i.test(pr.head.sha)
							? pr.head.sha
							: '';
					const runsPath = sha
						? `${prefix}/actions/runs?head_sha=${encodeURIComponent(sha)}&per_page=20`
						: '';
					const shouldFetchPrDetail =
						fetchDetail || (fetchConflicts && idx < OVERVIEW_PR_CONFLICT_LIMIT);
					const [dRes, rRes] = await Promise.all([
						shouldFetchPrDetail
							? cachedGet(detailPath, ttls.prDetail)
							: Promise.resolve(fromCacheOnly(detailPath)),
						runsPath
							? fetchDetail
								? cachedGet(runsPath, ttls.prDetail, {
										cacheErrors: new Set(['forbidden', 'not_found'])
									})
								: Promise.resolve(fromCacheOnly(runsPath))
							: Promise.resolve(null)
					]);
					if (dRes?.stale || rRes?.stale) {
						stale = true;
						const t0 = dRes?.staleAt ?? rRes?.staleAt ?? null;
						if (t0 !== null) staleAt = staleAt === null ? t0 : Math.min(staleAt, t0);
					}
					if (dRes?.kind === 'ok' || rRes?.kind === 'ok') {
						prDetails.set(num, {
							detail: dRes?.kind === 'ok' ? dRes.data : undefined,
							runs: rRes?.kind === 'ok' ? rRes.data : undefined
						});
					}
				})
			);
		}

		// Activité commits (cache 1 h min.) : lue si demandée (dépôt ouvert ou lot étalé), sinon reprise du cache.
		// Sans jeton, on laisse toujours ANON_BASE_RESERVE créneaux aux commits et à l'état de main.
		const actPath = `${prefix}/stats/commit_activity`;
		const actTtl = Math.max(HOUR_MS, ttls.activity);
		/** @type {{ kind: string, data: any, stale: boolean, staleAt?: number | null } | null} */
		let actRes = fromCacheOnly(actPath);
		let actSkippedForBudget = false;
		if (fetchActivity) {
			if (isFreshInCache(actPath, nowFn())) {
				actRes = await cachedGet(actPath, actTtl, {
					cacheErrors: new Set(['unprocessable', 'not_found', 'forbidden'])
				});
			} else if (!hasToken && anonBudgetRemaining(nowFn()) <= ANON_BASE_RESERVE) {
				activityBudgetSkipped = true;
				actSkippedForBudget = true;
			} else {
				actRes = await cachedGet(actPath, actTtl, {
					cacheErrors: new Set(['unprocessable', 'not_found', 'forbidden'])
				});
				if (actRes?.kind === 'budget') {
					activityBudgetSkipped = true;
					actSkippedForBudget = true;
				}
			}
		}
		if (actRes?.stale) {
			stale = true;
			if (actRes.staleAt)
				staleAt = staleAt === null ? actRes.staleAt : Math.min(staleAt, actRes.staleAt);
		}
		/** @type {import('./git.js').GitActivity} */
		const activity =
			actRes?.kind === 'ok'
				? mapGitHubActivity(actRes.data)
				: actSkippedForBudget
					? { status: 'budget', weeks26: [], total12: 0, total26: 0 }
					: !actRes
						? { status: 'unloaded', weeks26: [], total12: 0, total26: 0 }
						: actRes.kind === 'pending'
							? { status: 'pending', weeks26: [], total12: 0, total26: 0 }
							: { status: 'unavailable', weeks26: [], total12: 0, total26: 0 };

		// Trafic 14 j (cache 15 min) : exige un jeton + droit facultatif Administration: read ; jamais lu hors LAN.
		/** @type {import('./git.js').GitTraffic | null} */
		let traffic = null;
		if (skipTraffic) {
			traffic = null;
		} else if (!hasToken) {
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
				: fromCacheOnly(viewsPath);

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
				if (viewsRes.stale) stale = true;
				const [clonesRes, refsRes, pathsRes] = await Promise.all([
					fetchDetail
						? cachedGet(clonesPath, ttls.traffic, { cacheErrors: new Set(['forbidden']) })
						: Promise.resolve(fromCacheOnly(clonesPath)),
					fetchDetail
						? cachedGet(refsPath, ttls.traffic, { cacheErrors: new Set(['forbidden']) })
						: Promise.resolve(fromCacheOnly(refsPath)),
					fetchDetail
						? cachedGet(pathsPath, ttls.traffic, { cacheErrors: new Set(['forbidden']) })
						: Promise.resolve(fromCacheOnly(pathsPath))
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

		return { prDetails, recentRuns, activity, traffic, stale, staleAt };
	}

	/**
	 * Avant d'envoyer une salve en parallèle avec un jeton non encore vérifié (ou après un 401 expiré),
	 * sonde le premier dépôt seul : un jeton refusé (401) ne coûte ainsi qu'UN SEUL appel pour toute la source.
	 */
	async function ensureAuthProbe() {
		if (!hasToken || !repos.length) return;
		if (authVerified && !authFailed) return;
		if (nowFn() < authBlockedUntil) return;
		if (!authProbeInFlight) {
			authProbeInFlight = (async () => {
				await cachedGet(`/repos/${repos[0]}`, ttls.meta, {
					cacheErrors: new Set(['not_found', 'forbidden']),
					isMeta: true,
					slug: repos[0]
				});
			})().finally(() => {
				authProbeInFlight = null;
			});
		}
		await authProbeInFlight;
	}

	/**
	 * Lit les dépôts configurés :
	 * - détail coûteux (trafic, PR `/pulls/{n}`, actions PR et actions toutes branches) UNIQUEMENT
	 *   pour le dépôt ouvert (`detailSlug` : `opts.repo`, ou `selected` hors mode vue d'ensemble) ;
	 * - activité 12/26 sem. en vue d'ensemble (`opts.overviewActivity`) : au plus 1×/h par dépôt,
	 *   étalée par petits lots espacés (`ACTIVITY_STAGGER_GAP_MS`) pour éviter toute rafale ;
	 * - hors LAN (`outside: true`) : aucune lecture supplémentaire pour les dépôts privés,
	 *   activité servie uniquement pour un dépôt connu public, sortie filtrée par `screenGitData`.
	 * @param {{ repo?: string | null, outside?: boolean, overview?: boolean, overviewActivity?: boolean }} [opts]
	 * @returns {Promise<import('./git.js').GitData>}
	 */
	async function read(opts = {}) {
		const now = nowFn();
		const outside = Boolean(opts.outside);
		const overview = Boolean(opts.overview);
		const overviewActivity = Boolean(opts.overviewActivity);
		anonBudgetHit = false;
		activityBudgetSkipped = false;
		if (!repos.length) {
			const empty = {
				source: sourceName,
				provider: 'github',
				authenticated: hasToken,
				selected: null,
				stale: false,
				staleAt: null,
				rateLimited: false,
				rateResetAt: null,
				note: null,
				repos: [],
				summary: computeGitSummary([])
			};
			return outside ? /** @type {import('./git.js').GitData} */ (screenGitData(empty)) : empty;
		}

		// Garantit 1 seul appel réseau initial si le jeton est refusé (401).
		await ensureAuthProbe();

		// Sans jeton au-delà de 8 dépôts, lecture séquentielle pour prioriser les premiers dépôts dans le budget horaire (<= 48 req/h).
		let bases;
		if (!hasToken && repos.length > 8) {
			bases = [];
			for (const slug of repos) {
				bases.push(await readBase(slug, { outside }));
			}
		} else {
			bases = await Promise.all(repos.map((slug) => readBase(slug, { outside })));
		}

		const requested = typeof opts.repo === 'string' && repos.includes(opts.repo) ? opts.repo : null;
		const prelim = bases.map((b) => mapGitHubRepo({ ...b, now }));
		const eligible = outside ? prelim.filter((r) => r.isPublic === true && !r.error) : prelim;
		const selected =
			(requested && eligible.some((r) => r.id === requested) ? requested : null) ??
			eligible.find(repoNeedsAction)?.id ??
			eligible[0]?.id ??
			null;

		// En vue d'ensemble multi-dépôts sans dépôt ouvert (`opts.repo` absent), aucun détail coûteux n'est lu.
		const detailSlug =
			requested && eligible.some((r) => r.id === requested)
				? requested
				: overview && eligible.length >= 2
					? null
					: selected;

		// Étalement de l'activité en vue d'ensemble : au plus 2 dépôts par cycle (1 sans jeton), espacés de >= 20 s.
		/** @type {Set<string>} */
		const activityBatch = new Set();
		if (detailSlug) activityBatch.add(detailSlug);
		if (overviewActivity) {
			const lastAt = outside ? lastOutOverviewActivityAt : lastLanOverviewActivityAt;
			const eligibleSlugs = bases
				.filter((b) => !b.metaError && (!outside || b.meta?.private === false))
				.map((b) => b.slug);
			const needsFetch = eligibleSlugs.filter(
				(slug) =>
					!activityBatch.has(slug) && !isFreshInCache(`/repos/${slug}/stats/commit_activity`, now)
			);
			const actGap = hasToken ? ACTIVITY_STAGGER_GAP_AUTH_MS : ACTIVITY_STAGGER_GAP_MS;
			if (needsFetch.length > 0 && now - lastAt >= actGap) {
				const limit = hasToken ? ACTIVITY_BATCH_AUTH : ACTIVITY_BATCH_ANON;
				let picked = 0;
				for (const slug of needsFetch) {
					if (picked >= limit) break;
					activityBatch.add(slug);
					picked += 1;
				}
				if (picked > 0) {
					if (outside) lastOutOverviewActivityAt = now;
					else lastLanOverviewActivityAt = now;
				}
			}
		}

		// Étalement de la lecture `/pulls/{n}` (conflits seuls, 3 PR les plus récentes/dépôt, 15 min) avec jeton.
		/** @type {Set<string>} */
		const conflictBatch = new Set();
		if (hasToken) {
			const lastConfAt = outside ? lastOutConflictAt : lastLanConflictAt;
			const needsConflict = bases
				.filter(
					(b) =>
						!b.metaError &&
						(!outside || b.meta?.private === false) &&
						b.slug !== detailSlug &&
						Array.isArray(b.pulls) &&
						b.pulls.length > 0
				)
				.filter((b) => {
					const top = [...b.pulls]
						.sort(
							(a, c) =>
								(parseTime(c?.updated_at ?? c?.created_at) ?? 0) -
								(parseTime(a?.updated_at ?? a?.created_at) ?? 0)
						)
						.slice(0, OVERVIEW_PR_CONFLICT_LIMIT);
					return top.some((pr) => {
						const num = Number(pr?.number);
						return (
							Number.isInteger(num) &&
							num > 0 &&
							!isFreshInCache(`/repos/${b.slug}/pulls/${num}`, now)
						);
					});
				})
				.map((b) => b.slug);
			if (needsConflict.length > 0 && now - lastConfAt >= CONFLICT_STAGGER_GAP_MS) {
				for (const slug of needsConflict.slice(0, CONFLICT_BATCH_REPOS)) {
					conflictBatch.add(slug);
				}
				if (conflictBatch.size > 0) {
					if (outside) lastOutConflictAt = now;
					else lastLanConflictAt = now;
				}
			}
		}

		const details = await Promise.all(
			bases.map((b) => {
				const isPublic = b.meta?.private === false;
				if (b.metaError || (outside && !isPublic)) {
					return Promise.resolve({
						prDetails: new Map(),
						recentRuns: null,
						activity: /** @type {import('./git.js').GitActivity} */ ({
							status: 'unavailable',
							weeks26: [],
							total12: 0,
							total26: 0
						}),
						traffic: null,
						stale: false,
						staleAt: null
					});
				}
				return readDetail(b.slug, b.pulls, {
					fetchDetail: b.slug === detailSlug,
					fetchConflicts: conflictBatch.has(b.slug),
					fetchActivity: activityBatch.has(b.slug),
					skipTraffic: outside
				});
			})
		);

		const mapped = bases.map((b, i) =>
			mapGitHubRepo({
				...b,
				runs: details[i].recentRuns,
				prDetails: details[i].prDetails,
				activity: details[i].activity,
				traffic: details[i].traffic,
				now
			})
		);

		const anyStale = bases.some((b) => b.stale) || details.some((d) => d.stale);
		const staleTimes = [...bases.map((b) => b.staleAt), ...details.map((d) => d.staleAt)].filter(
			(v) => typeof v === 'number'
		);
		const staleAt = staleTimes.length ? Math.min(...staleTimes) : null;

		const rateLimited = nowFn() < rateBlockedUntil;
		const note = authFailed
			? t('Jeton GitHub refusé (HTTP 401). Vérifie la clé dans les réglages.')
			: rateLimited
				? t('Limite GitHub atteinte : reprise automatique après réinitialisation du quota.')
				: anyStale
					? t('Données en cache (GitHub temporairement injoignable).')
					: !hasToken && activityBudgetSkipped
						? t(
								'Sans jeton : activité mise de côté pour préserver commits et état de main (<= 48 req/h).'
							)
						: !hasToken && anonBudgetHit
							? t('Sans jeton : budget local atteint (< 50 req/h), reprise au prochain créneau.')
							: !hasToken
								? anonNoteFor(ttls.dynamic)
								: null;

		const result = {
			source: sourceName,
			provider: 'github',
			authenticated: hasToken,
			selected,
			stale: anyStale,
			staleAt,
			rateLimited,
			rateResetAt: rateLimited ? rateBlockedUntil : null,
			note,
			repos: mapped,
			summary: computeGitSummary(mapped)
		};
		return outside ? /** @type {import('./git.js').GitData} */ (screenGitData(result)) : result;
	}

	return {
		read,
		/** Nombre de dépôts configurés sur cette source. */
		repoCount: () => repos.length,
		/** @param {string} slug */
		hasRepo: (slug) => repos.includes(slug),
		/** @param {string} slug */
		isKnownPublic: (slug) => cache.get(`/repos/${slug}`)?.goodData?.private === false,
		/** @param {string} slug */
		hasCheckedMeta: (slug) => cache.has(`/repos/${slug}`),
		forget() {
			cache.clear();
			anonCallTimes = [];
			lastLanOverviewActivityAt = -Infinity;
			lastOutOverviewActivityAt = -Infinity;
			lastLanConflictAt = -Infinity;
			lastOutConflictAt = -Infinity;
			authVerified = !hasToken;
			authFailed = false;
			authFailures = 0;
			authBlockedUntil = 0;
		}
	};
}
