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
export const DOMAIN_SOON_DAYS = 30;
const DAY_MS = 86_400_000;
const RANK = { expired: 0, soon: 1, untrusted: 2, ok: 3, unknown: 4 };

/**
 * @typedef {{ host: string, origin: string, state: 'expired' | 'soon' | 'untrusted' | 'ok' | 'unknown', days: number | null, issuer: string, reason?: string }} Certificate
 * @typedef {{ domain: string, state: 'expired' | 'soon' | 'ok' | 'unknown', days: number | null, registrar: string, expiresAt: string | null }} DomainExpiry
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
				? { reason: state === 'unknown' ? t('injoignable') : t('non reconnu') }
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
 * Normalise une réponse RDAP (`events`, `entities`) pour l'échéance d'un nom de domaine.
 * @param {string} domain
 * @param {any} rdap
 * @param {number} [now]
 * @returns {DomainExpiry}
 */
export function mapRdapDomain(domain, rdap, now = Date.now()) {
	const events = Array.isArray(rdap?.events) ? rdap.events : [];
	const expEvent = events.find((/** @type {any} */ e) => e?.eventAction === 'expiration');
	const expMs = expEvent?.eventDate ? Date.parse(expEvent.eventDate) : NaN;
	const days = Number.isFinite(expMs) ? Math.floor((expMs - now) / DAY_MS) : null;
	const state =
		days === null ? 'unknown' : days < 0 ? 'expired' : days < DOMAIN_SOON_DAYS ? 'soon' : 'ok';

	const entities = Array.isArray(rdap?.entities) ? rdap.entities : [];
	const regEntity = entities.find(
		(/** @type {any} */ ent) => Array.isArray(ent?.roles) && ent.roles.includes('registrar')
	);
	let registrar = '';
	const vcard = Array.isArray(regEntity?.vcardArray?.[1]) ? regEntity.vcardArray[1] : [];
	const fn = vcard.find((/** @type {any} */ entry) => entry?.[0] === 'fn');
	if (typeof fn?.[3] === 'string') registrar = fn[3];
	else if (regEntity?.handle) registrar = String(regEntity.handle);

	return {
		domain,
		state,
		days,
		registrar: registrar.trim(),
		expiresAt: expEvent?.eventDate ? String(expEvent.eventDate) : null
	};
}

/**
 * Un certificat ou un domaine expiré / bientôt expiré : alerte simple.
 * @param {(ReturnType<typeof mapCertificates> & { domains?: DomainExpiry[] }) | null | undefined} card
 */
export function certificateAlerts(card) {
	const certs = (card?.rows ?? [])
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
			severity: /** @type {const} */ ('warning'),
			...(row.state === 'soon' ? { warn: true } : {})
		}));
	const domains = (card?.domains ?? [])
		.filter((d) => d.state === 'expired' || d.state === 'soon')
		.map((d) => ({
			id: `domain:${d.domain}`,
			title:
				d.state === 'expired'
					? t('Domaine {domain} expiré', { domain: d.domain })
					: t('Domaine {domain} expire dans {days} j', { domain: d.domain, days: d.days }),
			meta: d.registrar || 'RDAP',
			severity: /** @type {const} */ ('warning'),
			...(d.state === 'soon' ? { warn: true } : {})
		}));
	return [...certs, ...domains];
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
