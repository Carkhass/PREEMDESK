import http from 'node:http';
import https from 'node:https';

/**
 * Requête GET côté serveur. `insecure` accepte un certificat auto-signé ; `headersOnly`
 * s'arrête aux en-têtes, pour un simple test de présence.
 * @param {string} url
 * @param {{ headers?: Record<string, string>, timeoutMs?: number, insecure?: boolean, headersOnly?: boolean }} [options]
 * @returns {Promise<{ status: number, body: string, ms: number }>}
 */
export function request(url, options = {}) {
	const { headers = {}, timeoutMs = 4000, insecure = false, headersOnly = false } = options;
	const started = performance.now();
	return new Promise((resolve, reject) => {
		const client = url.startsWith('https:') ? https : http;
		const req = client.request(
			url,
			{ method: 'GET', headers, rejectUnauthorized: !insecure, timeout: timeoutMs },
			(res) => {
				const status = res.statusCode ?? 0;
				const ms = Math.round(performance.now() - started);
				if (headersOnly) {
					res.destroy();
					resolve({ status, body: '', ms });
					return;
				}
				let body = '';
				res.setEncoding('utf8');
				res.on('data', (chunk) => (body += chunk));
				res.on('end', () => resolve({ status, body, ms }));
				res.on('error', reject);
			}
		);
		req.on('timeout', () => req.destroy(new Error('délai dépassé')));
		req.on('error', reject);
		req.end();
	});
}
