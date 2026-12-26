import { t } from '#lib/i18n/t.js';
import { canServe } from '#lib/freshness.js';

/** Échecs de suite avant qu'une carte passe hors ligne : une coupure isolée ne s'affiche pas. */
const FAILURES_BEFORE_DOWN = 3;

/**
 * @typedef {{ data: any, status: 'ok' | 'down', source: 'live', fetchedAt: number }} Settled
 * @typedef {{ at: number, settled: Settled | null, failures: number, loading: Promise<Settled> | null }} CacheEntry
 */

/** @returns {CacheEntry} */
export const emptyEntry = () => ({ at: 0, settled: null, failures: 0, loading: null });

/**
 * Le relevé d'une carte à servir. Une valeur récente part tout de suite : la page n'attend pas le
 * service le plus lent. Une valeur trop vieille (personne n'a regardé depuis longtemps) n'est jamais
 * servie seule : on attend le relevé en cours.
 * @param {CacheEntry} entry
 * @param {{ ttl: number, refreshSeconds: number, label: string, load: () => Promise<any> }} options
 * @returns {Promise<Omit<Settled, 'fetchedAt'> & { age: number }>}
 */
export async function readEntry(entry, { ttl, refreshSeconds, label, load }) {
	const usable = entry.settled && canServe(Date.now() - entry.settled.fetchedAt, refreshSeconds);
	// Rien de servable et rien en cours (un relevé vient d'échouer sur une vieille valeur) : on relève
	// sans attendre l'échéance, plutôt que d'attendre un relevé qui n'existe pas.
	if (!entry.loading && (!usable || Date.now() - entry.at >= ttl)) refresh(entry, label, load);
	const { fetchedAt, ...result } = usable
		? /** @type {Settled} */ (entry.settled)
		: await /** @type {Promise<Settled>} */ (entry.loading);
	return { ...result, age: Date.now() - fetchedAt };
}

/**
 * Le résultat s'il arrive à temps, sinon `fallback` ; le relevé continue et remplit le cache.
 * @template T, F
 * @param {Promise<T>} promise
 * @param {number} ms
 * @param {F} fallback
 * @returns {Promise<T | F>}
 */
export function within(promise, ms, fallback) {
	/** @type {ReturnType<typeof setTimeout> | undefined} */
	let timer;
	const late = new Promise((resolve) => (timer = setTimeout(() => resolve(fallback), ms)));
	return Promise.race([promise, /** @type {Promise<F>} */ (late)]).finally(() =>
		clearTimeout(timer)
	);
}

/**
 * Relève une source. La carte ne passe hors ligne qu'après plusieurs échecs de suite.
 * @param {CacheEntry} entry
 * @param {string} label
 * @param {() => Promise<any>} load
 */
function refresh(entry, label, load) {
	entry.at = Date.now();
	entry.loading = load().then(
		(data) => {
			entry.settled = { data, status: 'ok', source: 'live', fetchedAt: Date.now() };
			entry.failures = 0;
			entry.loading = null;
			return entry.settled;
		},
		(error) => {
			entry.failures += 1;
			console.error(
				t('[preemdesk] {label} : {message} (échec {failures})', {
					label,
					message: error.message,
					failures: entry.failures
				})
			);
			if (!entry.settled || entry.failures >= FAILURES_BEFORE_DOWN) {
				entry.settled = { data: null, status: 'down', source: 'live', fetchedAt: Date.now() };
			}
			entry.loading = null;
			return entry.settled;
		}
	);
}
