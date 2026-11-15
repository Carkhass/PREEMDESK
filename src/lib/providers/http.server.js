import http from 'node:http';
import https from 'node:https';
import { isIP } from 'node:net';

/**
 * Requête GET côté serveur. `insecure` accepte un certificat auto-signé ; `headersOnly`
 * s'arrête aux en-têtes, pour un simple test de présence.
 * @param {string} url
 * @param {{ method?: string, headers?: Record<string, string>, body?: string, timeoutMs?: number, insecure?: boolean, headersOnly?: boolean, binary?: boolean }} [options]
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
		insecure = false,
		headersOnly = false,
		binary = false
	} = options;
	const started = performance.now();
	return new Promise((resolve, reject) => {
		const client = url.startsWith('https:') ? https : http;
		const req = client.request(
			url,
			// Sans `agent` partagé : réutiliser une connexion que le serveur vient de fermer fait échouer la
			// requête (ECONNRESET), ce qui arrive vite avec un widget qui interroge toutes les 5 s.
			{ method, headers, rejectUnauthorized: !insecure, timeout: timeoutMs, agent: false },
			(res) => {
				const status = res.statusCode ?? 0;
				const ms = Math.round(performance.now() - started);
				if (headersOnly) {
					res.destroy();
					resolve({ status, body: '', ms, headers: res.headers });
					return;
				}
				/** @type {Buffer[]} */
				const chunks = [];
				res.on('data', (chunk) => chunks.push(chunk));
				res.on('end', () => {
					const buffer = Buffer.concat(chunks);
					resolve({
						status,
						ms,
						headers: res.headers,
						body: binary ? '' : buffer.toString('utf8'),
						buffer: binary ? buffer : undefined
					});
				});
				res.on('error', reject);
			}
		);
		// Où tombe le délai : un nom de conteneur lent à résoudre n'est pas un service lent à répondre.
		let phase = isIP(new URL(url).hostname.replace(/^\[|\]$/g, ''))
			? 'connexion'
			: 'résolution du nom';
		req.on('socket', (socket) => {
			socket.once('lookup', () => (phase = 'connexion'));
			socket.once('connect', () => (phase = 'réponse'));
		});
		req.on('timeout', () => {
			const error = Object.assign(new Error(`délai dépassé (${phase})`), { code: 'ETIMEDOUT' });
			req.destroy(error);
		});
		req.on('error', reject);
		req.end(payload);
	});
}
