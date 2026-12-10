/**
 * Seerr (Overseerr, Jellyseerr, même API) : les demandes, les plus récentes d'abord, celles en attente en
 * tête. La liste de Seerr ne donne pas les titres : chacun est demandé une fois (`/movie/<id>`, `/tv/<id>`)
 * et gardé, un titre ne change pas.
 */

import { t } from '#lib/i18n/t.js';

/** Combien de demandes la carte reçoit au plus. */
export const REQUEST_COUNT = 12;
/** Titres gardés au plus, par source. */
const TITLE_CACHE = 500;

/** État d'une demande chez Seerr (`status`). */
const REQUEST = { pending: 1, approved: 2, declined: 3, failed: 4 };
/** État du média demandé (`media.status`). */
const MEDIA = { processing: 3, partial: 4, available: 5 };

/**
 * Ce que la carte dit d'une demande : en attente, refusée, en échec, puis l'avancée du média.
 * @param {any} request
 * @returns {'pending' | 'declined' | 'failed' | 'available' | 'partial' | 'processing' | 'approved'}
 */
export function requestState(request) {
	if (request?.status === REQUEST.pending) return 'pending';
	if (request?.status === REQUEST.declined) return 'declined';
	if (request?.status === REQUEST.failed) return 'failed';
	const media = request?.is4k ? request?.media?.status4k : request?.media?.status;
	if (media === MEDIA.available) return 'available';
	if (media === MEDIA.partial) return 'partial';
	if (media === MEDIA.processing) return 'processing';
	return 'approved';
}

/**
 * Les demandes dans la forme de la carte : en attente d'abord, puis les plus récentes.
 * @param {any} list Réponse de `/api/v1/request`.
 * @param {(request: any) => { title: string, year: string } | undefined} titleOf
 * @param {string | null} base L'adresse à ouvrir de Seerr : chaque demande mène à sa fiche.
 */
export function mapRequests(list, titleOf, base) {
	const items = (list?.results ?? []).map((/** @type {any} */ request) => {
		const kind = request.type === 'tv' ? 'tv' : 'movie';
		const tmdb = request.media?.tmdbId;
		const known = titleOf(request);
		return {
			id: String(request.id),
			title: known?.title ?? (kind === 'tv' ? t('Série') : t('Film')),
			year: known?.year ?? '',
			kind,
			user: request.requestedBy?.displayName ?? request.requestedBy?.username ?? '—',
			state: requestState(request),
			at: Math.round(Date.parse(request.createdAt) / 1000) || null,
			href: base && tmdb ? `${base}/${kind}/${tmdb}` : null
		};
	});
	return items.sort(
		(/** @type {any} */ a, /** @type {any} */ b) =>
			Number(b.state === 'pending') - Number(a.state === 'pending') || (b.at ?? 0) - (a.at ?? 0)
	);
}

/**
 * @param {{ url: string, key: string, href?: string, insecure?: boolean }} config
 * @param {(url: string, options?: any) => Promise<any>} json
 * @param {string | null} open L'adresse à ouvrir de la source.
 */
export function createSeerr(config, json, open) {
	const base = config.url.replace(/\/+$/, '');
	const headers = { 'X-Api-Key': String(config.key) };
	/** @param {string} path */
	const get = (path) =>
		json(`${base}${path}`, { headers, insecure: config.insecure, label: 'Seerr' });
	/** @type {Map<string, { title: string, year: string }>} */
	const titles = new Map();
	/** @param {any} request */
	const keyOf = (request) => `${request.type === 'tv' ? 'tv' : 'movie'}/${request.media?.tmdbId}`;

	/** @param {any} request */
	async function learnTitle(request) {
		const key = keyOf(request);
		if (titles.has(key) || !request.media?.tmdbId) return;
		const detail = await get(`/api/v1/${key}`).catch(() => null);
		if (!detail) return;
		if (titles.size >= TITLE_CACHE) titles.delete(titles.keys().next().value ?? '');
		titles.set(key, {
			title: String(detail.title ?? detail.name ?? ''),
			year: String(detail.releaseDate ?? detail.firstAirDate ?? '').slice(0, 4)
		});
	}

	return {
		async requests() {
			// Une vieille demande en attente tomberait des plus récentes : celles en attente sont lues à part.
			const [recent, waiting, count] = await Promise.all([
				get(`/api/v1/request?take=${REQUEST_COUNT}&skip=0&sort=added&filter=all`),
				get(`/api/v1/request?take=${REQUEST_COUNT}&skip=0&sort=added&filter=pending`),
				get('/api/v1/request/count')
			]);
			const seen = new Set();
			const list = {
				results: [...(waiting?.results ?? []), ...(recent?.results ?? [])].filter(
					(/** @type {any} */ request) => !seen.has(request.id) && seen.add(request.id)
				)
			};
			await Promise.all((list?.results ?? []).map(learnTitle));
			return {
				items: mapRequests(
					list,
					(request) => titles.get(keyOf(request)),
					open?.replace(/\/+$/, '') ?? null
				).slice(0, REQUEST_COUNT),
				counts: {
					pending: Number(count?.pending) || 0,
					processing: Number(count?.processing) || 0,
					available: Number(count?.available) || 0,
					total: Number(count?.total) || 0
				}
			};
		}
	};
}
