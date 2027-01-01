import { t } from '#lib/i18n/t.js';

const HISTORY = 16;
const TIMEOUT_MS = 3000;
/** Le second essai attend plus longtemps : un service lent finit par répondre, un service mort non. */
const SLOW_TIMEOUT_MS = 8000;
/**
 * Une panne ne compte qu'après ce délai sans la moindre réponse, donc après plusieurs relevés. La même règle
 * pour la tuile, la barre de dispo et l'alerte.
 */
export const CONFIRM_MS = 20000;
/**
 * Un service muet est réessayé une fois dans le même relevé : au démarrage du conteneur, le
 * réseau Docker partagé peut n'être branché qu'après quelques secondes, et un raté isolé ne dit rien.
 */
export const RETRY_MS = 3000;

/**
 * La dernière réponse de chaque adresse, et depuis quand elle se tait. Hors de `createPing` : un changement de
 * config ne doit pas faire renaître les pannes en cours.
 * @type {Map<string, { last?: ReturnType<typeof pingState>, since?: number }>}
 */
const KNOWN = new Map();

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
		const url = item.ping ?? item.href;
		/** @param {number} timeoutMs */
		const ask = (timeoutMs) =>
			request(url, {
				timeoutMs,
				insecure: true,
				headersOnly: true
			}).catch(() => null);
		const { last, since = Date.now() } = KNOWN.get(url) ?? {};
		const isDown = () => Date.now() - since >= CONFIRM_MS;
		// Déjà en panne : un seul essai, pour ne pas retarder les autres tuiles à chaque relevé.
		const first = isDown() ? null : await ask(TIMEOUT_MS);
		if (!first && !isDown()) await new Promise((resolve) => setTimeout(resolve, retryMs));
		const result = first ?? (await ask(SLOW_TIMEOUT_MS));
		const answer = pingState(result?.status ?? null, result?.ms);
		KNOWN.set(url, result ? { last: answer } : { last, since });
		// Un raté, pas encore une panne : la tuile garde son état, et `doubt` dit de ne rien en conclure.
		const doubt = !result && !isDown();
		const { state, meta } = doubt
			? (last ?? { state: 'unknown', meta: t('Vérification…') })
			: answer;
		const spark = [...(latencies.get(item.name) ?? []), ...(doubt ? [] : [result?.ms ?? 0])].slice(
			-HISTORY
		);
		latencies.set(item.name, spark);
		return {
			...base,
			state,
			meta: state === 'up' ? (item.meta ?? meta) : meta,
			...(doubt ? { doubt } : {}),
			...(state === 'off' ? { since } : {}),
			spark
		};
	}

	return async () => ({
		services: await Promise.all(
			(typeof groups === 'function' ? await groups() : groups).flatMap(({ group, items }) =>
				items.map((/** @type {any} */ item) => check(item, group))
			)
		)
	});
}
