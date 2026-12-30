import { t } from '#lib/i18n/t.js';
import http from 'node:http';
import https from 'node:https';
import { isIP } from 'node:net';
import { createGunzip } from 'node:zlib';

/** Au-delà, décompressée comprise, une réponse est refusée : la liste entière de qBittorrent pèse quelques Mo. */
const MAX_BODY_BYTES = 32 * 1024 * 1024;

/**
 * Requête GET côté serveur. `insecure` accepte un certificat auto-signé ; `headersOnly`
 * s'arrête aux en-têtes, pour un simple test de présence.
 * @param {string} url
 * @param {{ method?: string, headers?: Record<string, string>, body?: string, timeoutMs?: number, maxBytes?: number, insecure?: boolean, headersOnly?: boolean, binary?: boolean, socketPath?: string }} [options]
 * @returns {Promise<{ status: number, body: string, ms: number, headers: import('node:http').IncomingHttpHeaders, buffer?: Buffer }>}
 */
export async function request(url, options = {}) {
	try {
		return await send(url, options);
	} catch (error) {
		// Le serveur a fermé la connexion en pleine requête : un seul nouvel essai, sans bruit.
		if ((options.method ?? 'GET') === 'GET' && isReset(error)) return send(url, options);
		throw error;
	}
}

/** @param {any} error */
function isReset(error) {
	return error?.code === 'ECONNRESET' || error?.message === 'socket hang up';
}

/** L'échéance totale d'une requête, en multiple de son délai d'inactivité. */
const TOTAL_FACTOR = 4;

/**
 * @param {string} url
 * @param {NonNullable<Parameters<typeof request>[1]>} options
 * @returns {ReturnType<typeof request>}
 */
function send(url, options) {
	const {
		method = 'GET',
		headers = {},
		body: payload,
		timeoutMs = 4000,
		maxBytes = MAX_BODY_BYTES,
		insecure = false,
		headersOnly = false,
		binary = false,
		socketPath
	} = options;
	const started = performance.now();
	return new Promise((done, fail) => {
		/** @type {NodeJS.Timeout | undefined} */
		let deadline;
		/** @param {any} value */
		const resolve = (value) => {
			clearTimeout(deadline);
			done(value);
		};
		/** @param {any} error */
		const reject = (error) => {
			clearTimeout(deadline);
			fail(error);
		};
		const client = url.startsWith('https:') ? https : http;
		const req = client.request(
			url,
			// Sans `agent` partagé : réutiliser une connexion que le serveur vient de fermer fait échouer la
			// requête (ECONNRESET), ce qui arrive vite avec un widget qui interroge toutes les 5 s.
			{
				method,
				// Compressées, les métriques de Caddy ou les courbes de Proxmox pèsent 5 à 20 fois moins.
				headers: { 'Accept-Encoding': 'gzip', ...headers },
				rejectUnauthorized: !insecure,
				timeout: timeoutMs,
				agent: false,
				// Le socket Docker : l'adresse ne sert plus qu'à donner le chemin de la requête.
				...(socketPath ? { socketPath } : {})
			},
			(res) => {
				const status = res.statusCode ?? 0;
				const ms = Math.round(performance.now() - started);
				if (headersOnly) {
					res.destroy();
					resolve({ status, body: '', ms, headers: res.headers });
					return;
				}
				const body = res.headers['content-encoding'] === 'gzip' ? res.pipe(createGunzip()) : res;
				/** @type {Buffer[]} */
				const chunks = [];
				let size = 0;
				body.on('data', (chunk) => {
					size += chunk.length;
					// Une réponse énorme, ou une petite qui se décompresse en énorme, n'occupe pas la mémoire.
					if (size > maxBytes) {
						// La réponse a commencé : détruire la requête ne remonterait pas cette erreur.
						reject(Object.assign(new Error(t('réponse trop lourde')), { code: 'ETOOBIG' }));
						body.destroy();
						req.destroy();
						return;
					}
					chunks.push(chunk);
				});
				res.on('error', reject);
				if (body !== res) body.on('error', reject);
				body.on('end', () => {
					const buffer = Buffer.concat(chunks);
					resolve({
						status,
						ms,
						headers: res.headers,
						body: binary ? '' : buffer.toString('utf8'),
						buffer: binary ? buffer : undefined
					});
				});
			}
		);
		// Où tombe le délai : un nom de conteneur lent à résoudre n'est pas un service lent à répondre.
		let phase = isIP(new URL(url).hostname.replace(/^\[|\]$/g, ''))
			? 'connexion'
			: t('résolution du nom');
		req.on('socket', (socket) => {
			socket.once('lookup', () => (phase = 'connexion'));
			socket.once('connect', () => (phase = t('réponse')));
		});
		req.on('timeout', () => {
			const error = Object.assign(new Error(t('délai dépassé ({phase})', { phase })), {
				code: 'ETIMEDOUT'
			});
			req.destroy(error);
		});
		// Le délai ci-dessus compte l'inactivité : un service qui lâche un octet de temps en temps la repousse
		// sans fin. L'échéance totale coupe quand même.
		deadline = setTimeout(() => {
			reject(Object.assign(new Error(t('délai total dépassé')), { code: 'ETIMEDOUT' }));
			req.destroy();
		}, timeoutMs * TOTAL_FACTOR);
		req.on('error', reject);
		req.end(payload);
	});
}
