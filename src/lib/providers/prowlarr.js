import { t } from '#lib/i18n/t.js';
import { isLasting } from './lasting.js';

/**
 * Prowlarr : chaque indexeur, son état et ce qu'il a servi sur 7 jours. `/api/v1/indexer` les liste,
 * `/api/v1/indexerstatus` ne garde que ceux qu'il a mis de côté après des échecs (`disabledTill`), et
 * `/api/v1/indexerstats` compte requêtes, envois et temps de réponse.
 */

const WEEK_MS = 7 * 86_400_000;
const RANK = { failing: 0, ok: 1, off: 2 };
/**
 * Après un seul échec, Prowlarr met l'indexeur de côté cinq minutes : c'est la deuxième mise à l'écart qui
 * compte. Entre deux, l'indexeur a l'air sain jusqu'au prochain essai, un quart d'heure plus tard au plus.
 */
const FAILING = { afterMs: 10 * 60_000, clearMs: 20 * 60_000 };

/**
 * @typedef {{ id: number, name: string, state: 'failing' | 'ok' | 'off', queries: number | null, grabs: number | null, ms: number | null, protocol: string, until?: number, lasting?: boolean }} Indexer
 */

/**
 * @param {any} indexers `/api/v1/indexer`
 * @param {any} statuses `/api/v1/indexerstatus`
 * @param {any} stats `/api/v1/indexerstats`
 * @param {number} [now]
 */
export function mapIndexers(indexers, statuses, stats, now = Date.now()) {
	const list = Array.isArray(indexers) ? indexers : [];
	/** @type {Map<number, number>} */
	const down = new Map();
	for (const status of Array.isArray(statuses) ? statuses : []) {
		const until = Date.parse(status?.disabledTill ?? '');
		if (Number.isFinite(until) && until > now) down.set(status.indexerId, until);
	}
	const counts = new Map(
		(Array.isArray(stats?.indexers) ? stats.indexers : []).map((/** @type {any} */ item) => [
			item.indexerId,
			item
		])
	);
	/** @param {unknown} value */
	const num = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null);
	/** @type {Indexer[]} */
	const rows = list.map((indexer) => {
		const used = counts.get(indexer.id);
		const until = down.get(indexer.id);
		return {
			id: indexer.id,
			name: String(indexer.name ?? t('indexeur {id}', { id: indexer.id })),
			state: !indexer.enable ? 'off' : until ? 'failing' : 'ok',
			queries: num(used?.numberOfQueries),
			grabs: num(used?.numberOfGrabs),
			ms: num(used?.averageResponseTime),
			protocol: String(indexer.protocol ?? ''),
			...(until && indexer.enable ? { until } : {})
		};
	});
	rows.sort(
		(a, b) =>
			RANK[a.state] - RANK[b.state] ||
			(b.grabs ?? 0) - (a.grabs ?? 0) ||
			a.name.localeCompare(b.name)
	);
	return {
		total: rows.length,
		enabled: rows.filter((row) => row.state !== 'off').length,
		failing: rows.filter((row) => row.state === 'failing').length,
		rows
	};
}

/**
 * L'alerte des indexeurs en échec depuis un moment (`FAILING`) : elle vise la tuile de Prowlarr.
 * @param {ReturnType<typeof mapIndexers> & { source?: string } | null | undefined} card
 */
export function indexersAlert(card) {
	const failing = card?.rows.filter((row) => row.lasting && row.state !== 'off') ?? [];
	if (!failing.length) return null;
	return {
		title: t('alert.indexers', { n: failing.length }),
		meta: `${failing
			.slice(0, 3)
			.map((row) => row.name)
			.join(', ')}${failing.length > 3 ? '…' : ''}`,
		service: card?.source ?? 'prowlarr',
		short: t('alert.failing.short', { n: failing.length })
	};
}

/**
 * @param {{ url: string, key: string }} config
 * @param {(url: string, options?: any) => Promise<any>} json
 */
export function createProwlarr(config, json) {
	const base = config.url.replace(/\/+$/, '');
	const options = { headers: { 'X-Api-Key': config.key }, label: 'Prowlarr' };
	return async () => {
		const since = new Date(Date.now() - WEEK_MS).toISOString();
		const [indexers, statuses, stats] = await Promise.all([
			json(`${base}/api/v1/indexer`, options),
			json(`${base}/api/v1/indexerstatus`, options).catch(() => []),
			json(`${base}/api/v1/indexerstats?startDate=${encodeURIComponent(since)}`, options).catch(
				() => null
			)
		]);
		const card = mapIndexers(indexers, statuses, stats);
		for (const row of card.rows) {
			row.lasting = isLasting(`prowlarr:${base}:${row.id}`, row.state === 'failing', FAILING);
		}
		return card;
	};
}
