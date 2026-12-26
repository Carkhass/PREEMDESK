/**
 * Un lecteur de flux, pour le bandeau : ses articles non lus, mêlés flux par flux (`mixFeeds`). Miniflux
 * (`/v1/entries`, jeton `X-Auth-Token`), ou FreshRSS par son API Google Reader (mot de passe d'API, à
 * activer dans Profil › Gestion de l'API).
 */
import { t } from '#lib/i18n/t.js';
import { mixFeeds } from './feeds.js';
import { splitLogin } from './json.js';

const LIMIT = 40;
/** Le jeton de FreshRSS, gardé entre deux lectures : `url|utilisateur` → jeton. */
const TOKENS = new Map();

/**
 * @param {{ name: string, items: { title: string, href: string | null, at: number | null }[] }[]} groups
 * @param {number | null} unread
 */
const result = (groups, unread) => ({ unread, items: mixFeeds(groups) });

/**
 * Les articles regroupés par flux.
 * @param {{ feed: string, title: string, href: string | null, at: number | null }[]} entries
 */
function byFeed(entries) {
	/** @type {Map<string, { title: string, href: string | null, at: number | null }[]>} */
	const groups = new Map();
	for (const { feed, ...item } of entries) {
		if (!item.title) continue;
		groups.set(feed, [...(groups.get(feed) ?? []), item]);
	}
	return [...groups].map(([name, items]) => ({ name, items }));
}

/**
 * Miniflux : `/v1/entries?status=unread`.
 * @param {any} answer
 */
export function mapMiniflux(answer) {
	const entries = Array.isArray(answer?.entries) ? answer.entries : [];
	return result(
		byFeed(
			entries.map((/** @type {any} */ entry) => ({
				feed: String(entry.feed?.title ?? 'MINIFLUX'),
				title: String(entry.title ?? '').trim(),
				href: entry.url ? String(entry.url) : null,
				at: Date.parse(entry.published_at ?? '') || null
			}))
		),
		typeof answer?.total === 'number' ? answer.total : null
	);
}

/**
 * FreshRSS (Google Reader) : `stream/contents/…/reading-list`, puis le total de `unread-count`.
 * @param {any} stream
 * @param {any} counts
 */
export function mapFreshRss(stream, counts) {
	const items = Array.isArray(stream?.items) ? stream.items : [];
	const total = (Array.isArray(counts?.unreadcounts) ? counts.unreadcounts : []).find(
		(/** @type {any} */ entry) => String(entry.id).endsWith('/state/com.google/reading-list')
	)?.count;
	return result(
		byFeed(
			items.map((/** @type {any} */ item) => ({
				feed: String(item.origin?.title ?? 'FRESHRSS'),
				title: String(item.title ?? '').trim(),
				href: item.canonical?.[0]?.href ?? item.alternate?.[0]?.href ?? null,
				at: Number(item.published) * 1000 || null
			}))
		),
		typeof total === 'number' ? total : Number(total) || null
	);
}

/**
 * @param {'miniflux' | 'freshrss'} kind
 * @param {{ url: string, key?: string, login?: string, insecure?: boolean }} config
 * @param {(url: string, options?: any) => Promise<any>} json
 * @param {typeof import('./http.server.js').request} request
 */
export function createReader(kind, config, json, request) {
	const base = config.url.replace(/\/+$/, '');
	if (kind === 'miniflux') {
		return async () =>
			mapMiniflux(
				await json(
					`${base}/v1/entries?status=unread&order=published_at&direction=desc&limit=${LIMIT}`,
					{ headers: { 'X-Auth-Token': config.key }, insecure: config.insecure, label: 'Miniflux' }
				)
			);
	}
	const { user, password } = splitLogin(String(config.login ?? ''));
	const api = `${base}/api/greader.php`;
	const cacheKey = `${base}|${user}`;
	async function login() {
		const { status, body } = await request(`${api}/accounts/ClientLogin`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
			body: new URLSearchParams({ Email: user, Passwd: password }).toString(),
			insecure: config.insecure
		});
		const token = /^Auth=(.+)$/m.exec(body)?.[1]?.trim();
		if (status !== 200 || !token) {
			throw new Error(t('FreshRSS refuse ces identifiants (mot de passe d’API ?)'));
		}
		TOKENS.set(cacheKey, token);
		return token;
	}
	/** @param {string} path @param {string} token */
	const get = (path, token) =>
		json(`${api}${path}`, {
			headers: { Authorization: `GoogleLogin auth=${token}` },
			insecure: config.insecure,
			label: 'FreshRSS'
		});
	return async () => {
		const reading = `/reader/api/0/stream/contents/user/-/state/com.google/reading-list?xt=user/-/state/com.google/read&n=${LIMIT}&output=json`;
		let token = TOKENS.get(cacheKey) ?? (await login());
		const read = () =>
			Promise.all([
				get(reading, token),
				get('/reader/api/0/unread-count?output=json', token).catch(() => null)
			]);
		// Un jeton périmé : une nouvelle connexion, une fois.
		const [stream, counts] = await read().catch(async (error) => {
			if (!/HTTP 401/.test(String(error?.message))) throw error;
			token = await login();
			return read();
		});
		return mapFreshRss(stream, counts);
	};
}
