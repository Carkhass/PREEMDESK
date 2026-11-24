/**
 * CrowdSec : les décisions de son API locale (LAPI, `/v1/decisions`), lues avec une clé de bouncer, en lecture
 * seule. Seules les décisions prises chez soi comptent (`crowdsec` : un scénario, `cscli` : à la main) ; la
 * liste communautaire (`CAPI`, `lists`) en compte des dizaines de milliers, sans rapport avec ce qui frappe ici.
 * Le pays d'une adresse n'est que dans les alertes, réservées aux machines (un compte qui écrit) : pas ici.
 */

const LOCAL = new Set(['crowdsec', 'cscli']);
const UNITS = /** @type {Record<string, number>} */ ({
	h: 3600000,
	m: 60000,
	s: 1000,
	ms: 1,
	us: 0.001,
	µs: 0.001,
	ns: 0.000001
});

/**
 * Une durée de Go (`3h58m2.513s`, `-12s`), en millisecondes ; `null` si illisible.
 * @param {unknown} text
 */
export function goDuration(text) {
	const match = /^(-?)((?:\d+(?:\.\d+)?(?:h|ms|us|µs|ns|m|s))+)$/.exec(String(text ?? '').trim());
	if (!match) return null;
	let total = 0;
	for (const [, value, unit] of match[2].matchAll(/(\d+(?:\.\d+)?)(h|ms|us|µs|ns|m|s)/g)) {
		total += Number(value) * UNITS[unit];
	}
	return match[1] ? -total : total;
}

/** `crowdsecurity/ssh-bf` → `ssh-bf` ; une décision à la main garde son motif. @param {unknown} scenario */
const shortScenario = (scenario) => String(scenario ?? '').replace(/^[\w-]+\//, '') || '—';

/** @param {any} decisions réponse de `/v1/decisions` (`null` quand il n'y en a aucune) */
export function mapCrowdsec(decisions) {
	const bans = (Array.isArray(decisions) ? decisions : [])
		.filter((decision) => decision?.value && LOCAL.has(String(decision.origin)))
		.map((decision) => ({
			value: String(decision.value),
			scope: String(decision.scope ?? 'Ip'),
			type: String(decision.type ?? 'ban'),
			scenario: shortScenario(decision.scenario),
			manual: decision.origin === 'cscli',
			leftMs: goDuration(decision.duration)
		}))
		.filter((ban) => ban.leftMs === null || ban.leftMs > 0)
		// Les plus récentes d'abord : il leur reste le plus de temps.
		.sort((a, b) => (b.leftMs ?? 0) - (a.leftMs ?? 0));
	/** @type {Map<string, number>} */
	const counts = new Map();
	for (const ban of bans) counts.set(ban.scenario, (counts.get(ban.scenario) ?? 0) + 1);
	return {
		total: bans.length,
		bans: bans.slice(0, 200),
		scenarios: [...counts]
			.map(([name, count]) => ({ name, count }))
			.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
	};
}

/**
 * @param {{ url: string, key: string, insecure?: boolean }} config
 * @param {ReturnType<typeof import('./json.js').jsonClient>} json
 */
export function createCrowdsec(config, json) {
	// Le filtre `origins` réduit la réponse (LAPI 1.5 et plus) ; `mapCrowdsec` filtre de toute façon.
	const url = `${config.url.replace(/\/+$/, '')}/v1/decisions?origins=crowdsec,cscli`;
	return async () =>
		mapCrowdsec(
			await json(url, {
				label: 'CrowdSec',
				insecure: config.insecure,
				headers: { 'X-Api-Key': config.key }
			})
		);
}
