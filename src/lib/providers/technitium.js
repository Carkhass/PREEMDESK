/**
 * Technitium DNS Server : requêtes et blocages des dernières 24 h, état du blocage et version, dans la forme
 * commune des filtres DNS. Son API attend le jeton dans l'adresse (`?token=`) et répond toujours 200 :
 * c'est `status` qui dit si la demande est acceptée.
 */

/**
 * @param {any} stats `response` de `/api/dashboard/stats/get`
 * @param {any} settings `response` de `/api/settings/get`
 * @returns {import('./network.js').DnsFilter}
 */
export function mapTechnitium(stats, settings) {
	const counts = stats?.stats ?? {};
	return {
		name: 'Technitium',
		source: 'technitium',
		reachable: Boolean(stats || settings),
		version: typeof settings?.version === 'string' ? settings.version : null,
		running: Boolean(stats || settings),
		protection: typeof settings?.enableBlocking === 'boolean' ? settings.enableBlocking : null,
		queries: typeof counts.totalQueries === 'number' ? counts.totalQueries : null,
		blocked: typeof counts.totalBlocked === 'number' ? counts.totalBlocked : null,
		// Technitium ne donne pas de temps de réponse moyen.
		latencyMs: null
	};
}

/**
 * Une réponse de Technitium : son contenu, ou une erreur qui dit pourquoi elle est refusée.
 * @param {any} answer
 */
export function technitiumAnswer(answer) {
	if (answer?.status === 'ok') return answer.response;
	if (answer?.status === 'invalid-token') throw new Error('Technitium : jeton refusé');
	throw new Error(`Technitium : ${answer?.errorMessage ?? answer?.status ?? 'réponse illisible'}`);
}

/**
 * @param {{ url: string, key: string, insecure?: boolean }} config `key` : un jeton d'API.
 * @param {(url: string, options?: any) => Promise<any>} json
 */
export function createTechnitium(config, json) {
	const base = config.url.replace(/\/+$/, '');
	const token = encodeURIComponent(String(config.key ?? ''));
	/** @param {string} path */
	const get = (path) =>
		json(`${base}${path}${path.includes('?') ? '&' : '?'}token=${token}`, {
			insecure: config.insecure,
			label: 'Technitium'
		}).then(technitiumAnswer);
	return async () => {
		const [stats, settings] = await Promise.all([
			get('/api/dashboard/stats/get?type=LastDay').catch(() => undefined),
			get('/api/settings/get').catch(() => undefined)
		]);
		return mapTechnitium(stats, settings);
	};
}
