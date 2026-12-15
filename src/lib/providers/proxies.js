/**
 * Les hôtes publiés par un reverse proxy, pour la carte Certificats : Nginx Proxy Manager (ses proxy hosts
 * actifs qui ont un certificat) et Traefik (ses routeurs HTTP en TLS, les `Host(...)` de leur règle). Et où
 * chaque hôte renvoie (`routes`), pour ranger une tuile jointe par le proxy sous ce qu'il sert.
 * Lecture seule : un compte NPM aux droits « voir », l'API de Traefik.
 * @typedef {{ host: string, upstream: string }} Route
 */
import { basicAuth } from '#lib/sources/common.js';
import { splitLogin } from './json.js';

/** @param {any} hosts réponse de `/api/nginx/proxy-hosts` */
export const npmHosts = (hosts) =>
	(Array.isArray(hosts) ? hosts : [])
		.filter((host) => host?.enabled && host.certificate_id)
		.flatMap((host) => (Array.isArray(host.domain_names) ? host.domain_names : []));

/** @param {any} hosts réponse de `/api/nginx/proxy-hosts` @returns {Route[]} */
export const npmRoutes = (hosts) =>
	(Array.isArray(hosts) ? hosts : [])
		.filter((host) => host?.enabled && host.forward_host)
		.flatMap((host) =>
			(Array.isArray(host.domain_names) ? host.domain_names : []).map(
				(/** @type {string} */ name) => ({
					host: String(name).toLowerCase(),
					upstream: `${host.forward_scheme || 'http'}://${host.forward_host}:${host.forward_port || 80}`
				})
			)
		);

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
 * @param {any} routers réponse de `/api/http/routers`
 * @param {any} services réponse de `/api/http/services` : le premier serveur de chacun
 * @returns {Route[]}
 */
export function traefikRoutes(routers, services) {
	const list = Array.isArray(services) ? services : [];
	return (Array.isArray(routers) ? routers : [])
		.filter((router) => router?.status !== 'disabled' && router?.service)
		.flatMap((router) => {
			// `wiki` dans le routeur `wiki@file` désigne le service `wiki@file`.
			const provider = String(router.name ?? '').split('@')[1];
			const wanted = String(router.service).includes('@')
				? router.service
				: `${router.service}@${provider}`;
			const upstream = list.find((service) => service?.name === wanted)?.loadBalancer?.servers?.[0]
				?.url;
			if (!upstream) return [];
			return [...String(router.rule ?? '').matchAll(HOST_RULE)].flatMap(([, args]) =>
				[...args.matchAll(QUOTED)].map(([, host]) => ({ host: host.toLowerCase(), upstream }))
			);
		});
}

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
		const hosts = await json(`${base}/api/nginx/proxy-hosts`, {
			...options,
			headers: { Authorization: `Bearer ${token}` }
		});
		return { sites: npmHosts(hosts), routes: npmRoutes(hosts) };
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
	const options = { label: 'Traefik', insecure: config.insecure, headers };
	return async () => {
		const [routers, services] = await Promise.all([
			json(`${base}/api/http/routers?per_page=1000`, options),
			json(`${base}/api/http/services?per_page=1000`, options)
		]);
		return { sites: traefikHosts(routers), routes: traefikRoutes(routers, services) };
	};
}
