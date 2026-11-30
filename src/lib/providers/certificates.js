import { t } from '#lib/i18n/t.js';
/**
 * Les certificats des hôtes en https que Preemdesk connaît : adresses des tuiles et des sources, et sites
 * de Caddy, lus dans ses métriques (jamais son API d'administration). Une poignée de main TLS par hôte et
 * par heure (`certificatesOf`, `frame.server.js`) en donne l'échéance et l'émetteur.
 *
 * Let's Encrypt et ZeroSSL renouvellent à 30 jours de la fin : sous `SOON_DAYS`, le renouvellement a
 * échoué depuis deux semaines.
 */

export const SOON_DAYS = 14;
const DAY_MS = 86_400_000;
const RANK = { expired: 0, soon: 1, untrusted: 2, ok: 3, unknown: 4 };

/**
 * @typedef {{ host: string, origin: string, state: 'expired' | 'soon' | 'untrusted' | 'ok' | 'unknown', days: number | null, issuer: string, reason?: string }} Certificate
 */

/**
 * @param {Map<string, { verdict: string, reason?: string, expires?: number, issuer?: string }>} probes
 * @param {number} [now]
 */
export function mapCertificates(probes, now = Date.now()) {
	/** @type {Certificate[]} */
	const rows = [...probes].map(([origin, probe]) => {
		const url = new URL(origin);
		const days = probe.expires === undefined ? null : Math.floor((probe.expires - now) / DAY_MS);
		const state =
			days !== null && days < 0
				? 'expired'
				: days !== null && days < SOON_DAYS
					? 'soon'
					: probe.verdict === 'invalid'
						? 'untrusted'
						: probe.verdict === 'valid'
							? 'ok'
							: 'unknown';
		return {
			host: url.port ? url.host : url.hostname,
			origin,
			state,
			days,
			issuer: probe.issuer ?? '',
			// Refusé sans être expiré : une autorité à soi (Caddy `tls internal`), un auto-signé, un mauvais nom.
			...(state === 'untrusted' || state === 'unknown'
				? { reason: state === 'unknown' ? 'injoignable' : 'non reconnu' }
				: {})
		};
	});
	rows.sort(
		(a, b) =>
			RANK[a.state] - RANK[b.state] ||
			(a.days ?? Infinity) - (b.days ?? Infinity) ||
			a.host.localeCompare(b.host)
	);
	return {
		total: rows.length,
		expired: rows.filter((row) => row.state === 'expired').length,
		soon: rows.filter((row) => row.state === 'soon').length,
		rows
	};
}

/**
 * Un certificat expiré : critique, la page refuse déjà de s'ouvrir. Bientôt expiré : alerte simple.
 * @param {ReturnType<typeof mapCertificates> | null | undefined} card
 */
export function certificateAlerts(card) {
	return (card?.rows ?? [])
		.filter((row) => row.state === 'expired' || row.state === 'soon')
		.map((row) => ({
			id: `cert:${row.host}`,
			title:
				row.state === 'expired'
					? t('alert.cert.expired', { host: row.host })
					: t('alert.cert.soon', { host: row.host, days: row.days }),
			meta: row.issuer
				? t('alert.cert.issuer', { issuer: row.issuer })
				: t('alert.cert.notRenewed'),
			severity: /** @type {'critical' | 'warning'} */ (
				row.state === 'expired' ? 'critical' : 'warning'
			),
			...(row.state === 'soon' ? { warn: true } : {})
		}));
}

/**
 * Les sites d'un reverse proxy (métriques de Caddy, hôtes de NPM ou de Traefik) : des noms d'hôte, pas
 * les adresses IP, `localhost` ni les jokers.
 * @param {string[] | null | undefined} hosts
 */
export const siteOrigins = (hosts) =>
	(hosts ?? [])
		.filter((host) => /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(host))
		.map((host) => `https://${host.toLowerCase()}`);
