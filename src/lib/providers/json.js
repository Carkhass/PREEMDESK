import { t } from '#lib/i18n/t.js';

/**
 * Requête JSON qui ne laisse jamais de clé dans une erreur : seuls le service et le code
 * de réponse y figurent, pas l'adresse, qui peut contenir une clé d'API.
 * @param {typeof import('./http.server.js').request} request
 */
export function jsonClient(request) {
	/**
	 * @param {string} url
	 * @param {{ headers?: Record<string, string>, label?: string, insecure?: boolean, timeoutMs?: number, method?: string, body?: string, socketPath?: string }} [options]
	 * @returns {Promise<any>}
	 */
	return async function json(url, { label, ...options } = {}) {
		const name = label ?? new URL(url).hostname;
		const { status, body } = await request(url, options).catch((error) => {
			throw new Error(unreachable(name, error));
		});
		if (status !== 200)
			throw Object.assign(new Error(t('{name} a répondu HTTP {status}', { name, status })), {
				status
			});
		return JSON.parse(body);
	};
}

/**
 * Ce qu'on dit d'une requête qui n'a pas abouti. Un délai dépassé dit où il est tombé (résolution du
 * nom, connexion, réponse) : le service est peut-être lent, pas injoignable. Une réponse trop lourde
 * le dit aussi.
 * @param {string} name
 * @param {any} error
 */
export function unreachable(name, error) {
	return error?.code === 'ETIMEDOUT' || error?.code === 'ETOOBIG'
		? t('{name} : {message}', { name, message: error.message })
		: t('{name} injoignable ({code})', { name, code: error?.code ?? t('réseau') });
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
