import { t } from '#lib/i18n/t.js';

const HISTORY = 16;
const TIMEOUT_MS = 3000;
/**
 * Un service muet est réessayé une fois avant de passer au rouge : au démarrage du conteneur, le
 * réseau Docker partagé peut n'être branché qu'après quelques secondes, et un raté isolé ne dit rien.
 */
export const RETRY_MS = 3000;

/**
 * Résultat d'un test HTTP. Toute réponse sous 500 prouve que le service tourne : une page
 * de connexion (401, 403) ou une redirection comptent comme « up ».
 * @param {number | null} status `null` : pas de réponse.
 * @param {number} [ms]
 * @returns {{ state: 'up' | 'warn' | 'off', meta: string }}
 */
export function pingState(status, ms) {
	if (status === null) return { state: 'off', meta: t('hors ligne') };
	if (status >= 500) return { state: 'warn', meta: `HTTP ${status}` };
	return { state: 'up', meta: `${ms} ms` };
}

/**
 * Ajoute à chaque service en ligne la mesure demandée dans la config (`metric`).
 * Une mesure indisponible laisse simplement la latence.
 * @param {any[]} services
 * @param {Record<string, string | null | undefined>} values
 */
export function applyMetrics(services, values) {
	return services.map(({ metric, ...service }) => {
		const value = metric ? values[metric] : null;
		return value && service.state === 'up'
			? { ...service, meta: `${value} · ${service.meta}` }
			: service;
	});
}

/**
 * @param {any[] | (() => Promise<any[]>)} groups `services` de la config, ou de quoi la relire à chaque
 *   relevé (les tuiles des étiquettes Docker vont et viennent avec leurs conteneurs).
 * @param {typeof import('./http.server.js').request} request
 * @param {number} [retryMs]
 */
export function createPing(groups, request, retryMs = RETRY_MS) {
	/** @type {Map<string, number[]>} */
	const latencies = new Map();

	/**
	 * @param {any} item
	 * @param {string} group
	 */
	async function check(item, group) {
		const base = {
			name: item.name,
			mono: item.mono ?? item.name.slice(0, 2).toUpperCase(),
			icon: item.icon,
			group,
			href: item.href,
			metric: item.metric,
			severity: item.severity,
			...(item.frame !== undefined ? { frame: item.frame } : {})
		};
		if (item.ping === false) {
			return { ...base, state: 'unknown', meta: item.meta ?? t('non surveillé'), spark: [] };
		}
		// Aucun identifiant n'est envoyé : accepter un certificat auto-signé ne risque rien ici.
		const ask = () =>
			request(item.ping ?? item.href, {
				timeoutMs: TIMEOUT_MS,
				insecure: true,
				headersOnly: true
			}).catch(() => null);
		const result =
			(await ask()) ?? (await new Promise((resolve) => setTimeout(resolve, retryMs)).then(ask));
		const { state, meta } = pingState(result?.status ?? null, result?.ms);
		const spark = [...(latencies.get(item.name) ?? []), result?.ms ?? 0].slice(-HISTORY);
		latencies.set(item.name, spark);
		return { ...base, state, meta: state === 'up' ? (item.meta ?? meta) : meta, spark };
	}

	return async () => ({
		services: await Promise.all(
			(typeof groups === 'function' ? await groups() : groups).flatMap(({ group, items }) =>
				items.map((/** @type {any} */ item) => check(item, group))
			)
		)
	});
}
