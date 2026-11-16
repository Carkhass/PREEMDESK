import { request } from '#lib/providers/http.server.js';

/**
 * Le test de Pi-hole ouvre une session : on la referme aussitôt, pour ne pas occuper une de ses places.
 * @param {Record<string, unknown>} values
 * @param {string} body
 * @param {number} timeoutMs
 */
export async function afterProbe(values, body, timeoutMs) {
	let sid;
	try {
		sid = JSON.parse(body)?.session?.sid;
	} catch {
		return;
	}
	if (typeof sid !== 'string') return;
	await request(`${values.url}/api/auth`, {
		method: 'DELETE',
		headers: { 'X-FTL-SID': sid },
		timeoutMs
	}).catch(() => {});
}
