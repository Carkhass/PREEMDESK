import { t } from '#lib/i18n/t.js';

/**
 * Technitium DNS Server : requêtes et blocages des dernières 24 h, état du blocage et version, dans la forme
 * commune des filtres DNS. Son API attend le jeton dans l'adresse (`?token=`) et répond toujours 200 :
 * c'est `status` qui dit si la demande est acceptée.
 */

/**
 * Les requêtes de l'heure en cours, que `LastDay` ne compte pas encore : Technitium ne remplit sa dernière case
 * horaire qu'une fois l'heure finie. On prend alors les minutes de `LastHour` qui en font partie ; rien si la
 * case est déjà remplie.
 * @param {any} day `response` de `stats/get?type=LastDay&utc=true`
 * @param {any} hour `response` de `stats/get?type=LastHour&utc=true`
 */
export function currentHour(day, hour) {
	/** @param {any} chart @param {string} label @returns {number[]} */
	const series = (chart, label) =>
		chart?.datasets?.find((/** @type {any} */ set) => set.label === label)?.data ?? [];
	const last = day?.mainChartData?.labels?.at(-1);
	const start = Date.parse(last);
	if (!Number.isFinite(start) || series(day.mainChartData, 'Total').at(-1)) {
		return { queries: 0, blocked: 0 };
	}
	const minutes = hour?.mainChartData?.labels ?? [];
	/** @param {string} label */
	const sum = (label) =>
		series(hour.mainChartData, label).reduce(
			(total, value, i) => (Date.parse(minutes[i]) >= start ? total + (Number(value) || 0) : total),
			0
		);
	return { queries: sum('Total'), blocked: sum('Blocked') };
}

/**
 * @param {any} stats `response` de `/api/dashboard/stats/get?type=LastDay`
 * @param {any} settings `response` de `/api/settings/get`
 * @param {any} [hour] `response` de `/api/dashboard/stats/get?type=LastHour`
 * @returns {import('./network.js').DnsFilter}
 */
export function mapTechnitium(stats, settings, hour) {
	const counts = stats?.stats ?? {};
	const now = currentHour(stats, hour);
	return {
		name: 'Technitium',
		source: 'technitium',
		reachable: Boolean(stats || settings),
		version: typeof settings?.version === 'string' ? settings.version : null,
		running: Boolean(stats || settings),
		protection: typeof settings?.enableBlocking === 'boolean' ? settings.enableBlocking : null,
		queries: typeof counts.totalQueries === 'number' ? counts.totalQueries + now.queries : null,
		blocked: typeof counts.totalBlocked === 'number' ? counts.totalBlocked + now.blocked : null,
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
	if (answer?.status === 'invalid-token') throw new Error(t('Technitium : jeton refusé'));
	throw new Error(
		t('{name} : {message}', {
			name: 'Technitium',
			message: answer?.errorMessage ?? answer?.status ?? t('réponse illisible')
		})
	);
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
		const [stats, settings, hour] = await Promise.all([
			get('/api/dashboard/stats/get?type=LastDay&utc=true').catch(() => undefined),
			get('/api/settings/get').catch(() => undefined),
			get('/api/dashboard/stats/get?type=LastHour&utc=true').catch(() => undefined)
		]);
		return mapTechnitium(stats, settings, hour);
	};
}
