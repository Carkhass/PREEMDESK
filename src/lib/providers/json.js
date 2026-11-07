/**
 * Requête JSON qui ne laisse jamais de clé dans une erreur : seuls le service et le code
 * de réponse y figurent, pas l'adresse, qui peut contenir une clé d'API.
 * @param {typeof import('./http.server.js').request} request
 */
export function jsonClient(request) {
	/**
	 * @param {string} url
	 * @param {{ headers?: Record<string, string>, label?: string, insecure?: boolean, timeoutMs?: number, method?: string, body?: string }} [options]
	 * @returns {Promise<any>}
	 */
	return async function json(url, { label, ...options } = {}) {
		const name = label ?? new URL(url).hostname;
		const { status, body } = await request(url, options).catch((error) => {
			throw new Error(`${name} injoignable (${error.code ?? 'réseau'})`);
		});
		if (status !== 200) throw new Error(`${name} a répondu HTTP ${status}`);
		return JSON.parse(body);
	};
}

/**
 * Sépare `utilisateur!mot de passe`. Seul le premier `!` compte : le mot de passe peut en contenir.
 * @param {string} login
 */
export function splitLogin(login) {
	const at = login.indexOf('!');
	return at === -1
		? { user: login, password: '' }
		: { user: login.slice(0, at), password: login.slice(at + 1) };
}
