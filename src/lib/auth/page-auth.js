import { inRanges, parseAddress } from '#lib/zones.js';

/**
 * L'accès à la page : qui doit s'identifier, et s'il l'est. Deux moyens, seuls ou ensemble :
 * - un mot de passe pour la page (`PREEMDESK_AUTH_PASSWORD`), qui ouvre une session de 30 jours ;
 * - l'en-tête d'un proxy d'authentification (Cloudflare Access, Authelia, Authentik…), nommé par
 *   `auth.header`, cru seulement d'un proxy déclaré dans `zones.proxies` : n'importe qui peut écrire
 *   cet en-tête lui-même.
 * Sans aucun des deux, la page reste ouverte comme avant. `auth.zones` dit qui doit s'identifier :
 * l'extérieur seulement (par défaut), ou tout le monde.
 *
 * @typedef {{ required: boolean, ok: boolean, via: 'proxy' | 'password' | null, user: string | null, spoofed: boolean }} PageAuth
 */

/**
 * @param {{ auth?: { zones?: 'outside' | 'all', header?: string }, zones?: { proxies?: string[] } }} config
 * @param {{
 *   zone: 'lan' | 'outside',
 *   peer: string | null,
 *   header: (name: string) => string | null | undefined,
 *   password: boolean,
 *   session: boolean
 * }} visit `password` : un mot de passe de page est défini ; `session` : son cookie est valide.
 * @returns {PageAuth}
 */
export function pageAuth(config, visit) {
	const name = config.auth?.header?.trim();
	const proxies = config.zones?.proxies ?? [];
	const value = name ? String(visit.header(name) ?? '').trim() : '';
	const peer = parseAddress(visit.peer);
	const trusted = !!peer && proxies.length > 0 && inRanges(peer, proxies);
	const fromProxy = !!value && trusted;
	const spoofed = !!value && !trusted;

	const active = visit.password || !!name;
	const required =
		active && ((config.auth?.zones ?? 'outside') === 'all' || visit.zone === 'outside');
	const via = fromProxy ? 'proxy' : visit.session ? 'password' : null;
	return {
		required,
		ok: !required || via !== null,
		via,
		user: fromProxy ? value.slice(0, 120) : null,
		spoofed
	};
}

/**
 * Ce qui reste ouvert sans être identifié : l'écran de connexion, son API, la révision de la config
 * (un nombre), l'état de santé, que le HEALTHCHECK de Docker interroge (sans version de l'extérieur), et le
 * schéma du YAML, que l'éditeur lit (le format, rien de ce homelab), et les styles de custom.css.
 * @param {string} pathname
 */
export const openWithoutAuth = (pathname) =>
	pathname === '/login' ||
	pathname.startsWith('/login/') ||
	pathname === '/api/auth' ||
	pathname === '/api/version' ||
	pathname === '/api/health' ||
	// Le MCP et le webhook d'événements ont chacun leur jeton Bearer dédié : pas de cookie de page.
	pathname === '/api/events' ||
	pathname === '/mcp' ||
	pathname === '/preemdesk.schema.json' ||
	pathname === '/custom.css';

/**
 * L'adresse où revenir après la connexion : un chemin de ce site, jamais une adresse ailleurs.
 * @param {string | null} to
 */
export function returnPath(to) {
	const path = String(to ?? '');
	return path.startsWith('/') && !path.startsWith('//') && !path.startsWith('/\\') ? path : '/';
}
