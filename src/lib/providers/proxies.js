/**
 * Les hôtes publiés par un reverse proxy, pour la carte Certificats : Nginx Proxy Manager (ses proxy hosts
 * actifs qui ont un certificat) et Traefik (ses routeurs HTTP en TLS, les `Host(...)` de leur règle).
 * Lecture seule : un compte NPM aux droits « voir », l'API de Traefik.
 */
import { basicAuth } from '#lib/sources/common.js';
import { splitLogin } from './json.js';

/** @param {any} hosts réponse de `/api/nginx/proxy-hosts` */
export const npmHosts = (hosts) =>
	(Array.isArray(hosts) ? hosts : [])
		.filter((host) => host?.enabled && host.certificate_id)
		.flatMap((host) => (Array.isArray(host.domain_names) ? host.domain_names : []));

const HOST_RULE = /\bHost\(([^)]*)\)/g;
const QUOTED = /[`"']([^`"']+)[`"']/g;

/** @param {any} routers réponse de `/api/http/routers` ; `Host(\`a\`, \`b\`)` de Traefik 2 compris */
export const traefikHosts = (routers) =>
	(Array.isArray(routers) ? routers : [])
		.filter((router) => router?.tls && router.status !== 'disabled')
		.flatMap((router) =>
			[...String(router.rule ?? '').matchAll(HOST_RULE)].flatMap(([, args]) =>
				[...args.matchAll(QUOTED)].map(([, host]) => host)
			)
		);

/**
 * @param {{ url: string, login: string, insecure?: boolean }} config
 * @param {ReturnType<typeof import('./json.js').jsonClient>} json
 */
export function createNpm(config, json) {
	const base = config.url.replace(/\/+$/, '');
	const options = { label: 'Nginx Proxy Manager', insecure: config.insecure };
	return async () => {
		const { user, password } = splitLogin(config.login);
		// Un jeton par lecture : relue toutes les 10 min, la session ne vaut pas d'être gardée.
		const { token } = await json(`${base}/api/tokens`, {
			...options,
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ identity: user, secret: password })
		});
		return npmHosts(
			await json(`${base}/api/nginx/proxy-hosts`, {
				...options,
				headers: { Authorization: `Bearer ${token}` }
			})
		);
	};
}

/**
 * @param {{ url: string, login?: string, insecure?: boolean }} config
 * @param {ReturnType<typeof import('./json.js').jsonClient>} json
 */
export function createTraefik(config, json) {
	const base = config.url.replace(/\/+$/, '');
	const login = config.login ? splitLogin(config.login) : null;
	const headers = login ? { Authorization: basicAuth(login.user, login.password) } : undefined;
	return async () =>
		traefikHosts(
			await json(`${base}/api/http/routers?per_page=1000`, {
				label: 'Traefik',
				insecure: config.insecure,
				headers
			})
		);
}
