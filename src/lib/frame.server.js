import { t } from '#lib/i18n/t.js';
import { isIP } from 'node:net';
import tls from 'node:tls';

/**
 * Le certificat d'un service, vu par le serveur avant que la page l'ouvre dans sa fenêtre. Un
 * certificat que le navigateur refuserait (auto-signé, expiré, au mauvais nom) y laisserait une
 * fenêtre vide ; accepté un jour à la main, il ferait perdre son cadenas à toute la page. Le serveur
 * fait une poignée de main TLS, rien de plus, et la page ouvre ces services dans un onglet.
 *
 * Le serveur juge avec les autorités de Node (celles de Mozilla), plus `NODE_EXTRA_CA_CERTS` : une
 * autorité à soi, que le navigateur connaît mais pas lui, envoie ses services dans un onglet, sans
 * autre dommage. Un service injoignable depuis le serveur reste ouvert dans la page, comme avant :
 * seul un certificat lu et refusé compte.
 */

/** @typedef {'valid' | 'invalid' | 'unknown'} Verdict */
/**
 * @typedef {{ verdict: Verdict, reason?: string, expires?: number, issuer?: string }} Probe `expires` : fin de
 *   validité du certificat, en millisecondes ; `issuer` : son émetteur (organisation, sinon nom).
 */

/** Un verdict tient une heure : un certificat change rarement, un renouvellement le garde valide. */
const VERDICT_MS = 60 * 60 * 1000;
/** Injoignable : on réessaie plus tôt. */
const UNKNOWN_MS = 5 * 60 * 1000;
const PROBE_TIMEOUT_MS = 4000;
/** Ce que la page attend, au plus, les sondes en cours : un service lent ne la retient pas. */
const WAIT_MS = 400;

/**
 * Sur `globalThis` : le rechargement à chaud ne refait pas toutes les poignées de main.
 * @type {{ __preemdeskCertificates?: Map<string, Probe & { until: number, pending?: Promise<Probe> }> }}
 */
const holder = /** @type {any} */ (globalThis);
const store = () => (holder.__preemdeskCertificates ??= new Map());

/**
 * Une poignée de main TLS avec une origine `https://hôte[:port]`, sans requête HTTP.
 * @param {string} origin
 * @param {(options: import('node:tls').ConnectionOptions) => import('node:tls').TLSSocket} [connect]
 * @returns {Promise<Probe>}
 */
export function probeCertificate(origin, connect = tls.connect) {
	return new Promise((resolve) => {
		const url = new URL(origin);
		const host = url.hostname.replace(/^\[|\]$/g, '');
		/** @type {import('node:tls').TLSSocket | undefined} */
		let socket;
		let done = false;
		/** @param {Probe} result */
		const finish = (result) => {
			if (done) return;
			done = true;
			socket?.destroy();
			resolve(result);
		};
		try {
			socket = connect({
				host,
				port: Number(url.port || 443),
				// Le nom demandé, sauf pour une adresse IP (la RFC 6066 l'interdit) : le certificat est
				// alors vérifié contre l'IP elle-même.
				servername: isIP(host) ? undefined : host,
				// Pour lire le verdict au lieu d'une erreur : rien n'est envoyé après la poignée de main.
				rejectUnauthorized: false
			});
		} catch (error) {
			finish({
				verdict: 'unknown',
				reason: error instanceof Error ? error.message : String(error)
			});
			return;
		}
		socket.setTimeout(PROBE_TIMEOUT_MS, () =>
			finish({ verdict: 'unknown', reason: t('délai dépassé') })
		);
		socket.once('secureConnect', () => {
			const peer = socket?.getPeerCertificate?.();
			const expires = Date.parse(peer?.valid_to ?? '');
			const issuer = peer?.issuer?.O || peer?.issuer?.CN;
			const about = {
				...(Number.isFinite(expires) ? { expires } : {}),
				...(issuer ? { issuer: String(issuer) } : {})
			};
			finish(
				socket?.authorized
					? { verdict: 'valid', ...about }
					: {
							verdict: 'invalid',
							reason: String(socket?.authorizationError ?? t('refusé')),
							...about
						}
			);
		});
		socket.once('error', (/** @type {NodeJS.ErrnoException} */ error) =>
			finish({ verdict: 'unknown', reason: error.code ?? error.message })
		);
	});
}

/**
 * Ce qu'on sait du certificat de chaque origine `https:` de `origins`. Chaque origine est sondée une fois
 * par heure ; pendant une nouvelle sonde, l'ancien verdict tient. On attend au plus `wait` ms les sondes
 * en cours, puis on prend ce qui est su.
 * @param {string[]} origins
 * @param {{
 *   wait?: number,
 *   clock?: () => number,
 *   connect?: (options: import('node:tls').ConnectionOptions) => import('node:tls').TLSSocket
 * }} [options]
 * @returns {Promise<Map<string, Probe>>}
 */
export async function certificatesOf(origins, { wait = WAIT_MS, clock = Date.now, connect } = {}) {
	const known = store();
	const wanted = [...new Set(origins)].filter((origin) => origin.startsWith('https:'));
	/** @type {Promise<Probe>[]} */
	const pending = [];
	for (const origin of wanted) {
		const entry = known.get(origin);
		if (entry?.pending) {
			pending.push(entry.pending);
			continue;
		}
		if (entry && entry.until > clock()) continue;
		const probe = probeCertificate(origin, connect).then((result) => {
			if (result.verdict === 'invalid' && entry?.verdict !== 'invalid') {
				console.info(
					t(
						'[preemdesk] {origin} : certificat refusé ({reason}), ouvert dans un onglet plutôt que dans la page',
						{ origin, reason: result.reason }
					)
				);
			}
			known.set(origin, {
				...result,
				until: clock() + (result.verdict === 'unknown' ? UNKNOWN_MS : VERDICT_MS)
			});
			return result;
		});
		known.set(origin, { ...(entry ?? { verdict: 'unknown' }), until: 0, pending: probe });
		pending.push(probe);
	}
	if (pending.length) {
		/** @type {ReturnType<typeof setTimeout> | undefined} */
		let timer;
		await Promise.race([
			Promise.allSettled(pending),
			new Promise((resolve) => (timer = setTimeout(resolve, wait)))
		]);
		clearTimeout(timer);
	}
	return new Map(
		wanted.flatMap((origin) => {
			const entry = known.get(origin);
			return entry ? [[origin, entry]] : [];
		})
	);
}

/**
 * Les origines dont le certificat est refusé, parmi `origins` : la page les ouvre dans un onglet.
 * @param {string[]} origins
 * @param {Parameters<typeof certificatesOf>[1]} [options]
 * @returns {Promise<string[]>}
 */
export async function untrustedOrigins(origins, options) {
	const known = await certificatesOf(origins, options);
	return [...known].filter(([, probe]) => probe.verdict === 'invalid').map(([origin]) => origin);
}
