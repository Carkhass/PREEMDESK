import { openAddress } from '#lib/config/instances.js';
import { SOURCES } from '#lib/sources/index.js';

/**
 * Les services dont l'interface plante dans une page d'une autre origine, quels que soient les en-têtes du
 * reverse proxy : qBittorrent 5 lit `window.parent.qBittorrent` au démarrage, et reste vide, sans torrents.
 * Leurs liens s'ouvrent dans un onglet.
 */
const UNFRAMEABLE_KINDS = SOURCES.filter((source) => source.frame === false).map(({ id }) => id);

/**
 * Un lien de service peut-il s'ouvrir dans la page ? Un navigateur ne dit pas à une page si une iframe
 * a été refusée : on écarte ce qui est certain, et le reste garde un bouton pour ouvrir un onglet.
 * @param {string} href
 * @param {string} pageProtocol `http:` ou `https:`
 * @param {string[]} refused Les origines des services marqués `frame: false`.
 */
export function canFrame(href, pageProtocol, refused = []) {
	let url;
	try {
		url = new URL(href);
	} catch {
		return false;
	}
	if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
	// Une page en https ne peut pas contenir une page en http : le navigateur la bloquerait.
	if (pageProtocol === 'https:' && url.protocol === 'http:') return false;
	return !refused.includes(url.origin);
}

/**
 * L'adresse tapée dans le champ de la fenêtre, complète ; `null` si ce n'est pas une adresse web.
 * @param {string} text
 * @returns {string | null}
 */
export function normalizeAddress(text) {
	const value = text.trim();
	if (!value || /\s/.test(value)) return null;
	const scheme = /^[a-z][a-z0-9+.-]*:/i.test(value) && !/^[^/]+:\d+(\/|$)/.test(value);
	try {
		const url = new URL(scheme ? value : `https://${value}`);
		return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
	} catch {
		return null;
	}
}

/**
 * Les origines en https que la page peut ouvrir dans sa fenêtre : les tuiles de service et l'adresse
 * de chaque source (titre des cartes, invités, gestionnaires). Le serveur vérifie leur certificat
 * (`frame.server.js`).
 * @param {any} config
 * @returns {string[]}
 */
export function frameOrigins(config) {
	const tiles = (config.services ?? [])
		.flatMap((/** @type {any} */ group) => group.items ?? [])
		.flatMap((/** @type {any} */ item) => originOf(item.href));
	const sources = Object.values(config.providers ?? {}).flatMap((source) =>
		originOf(openAddress(source))
	);
	return [...new Set([...tiles, ...sources])].filter((origin) => origin.startsWith('https:'));
}

/** @param {string | null | undefined} href */
function originOf(href) {
	try {
		return [new URL(/** @type {string} */ (href)).origin];
	} catch {
		return [];
	}
}

/**
 * Les origines des services qui ne s'ouvrent pas dans la page : ceux marqués `frame: false`, ceux
 * dont l'interface ne le supporte pas, et ceux au certificat auto-signé.
 *
 * Un certificat auto-signé (`insecure: true`) : sans exception dans le navigateur, la fenêtre resterait
 * vide ; avec une exception acceptée un jour (le cas de Proxmox, de Portainer), elle s'ouvrirait, et
 * toute la page perdrait son cadenas (« contenu actif avec des erreurs de certificat »). Seulement
 * quand l'adresse à ouvrir est celle de l'API : un `href` vers un autre hôte a son propre certificat.
 * @param {any} config
 * @returns {string[]}
 */
export function refusedOrigins(config) {
	const marked = (config.services ?? [])
		.flatMap((/** @type {any} */ group) => group.items ?? [])
		.filter((/** @type {any} */ item) => item.frame === false)
		.flatMap((/** @type {any} */ item) => originOf(item.href));
	const sources = Object.entries(config.providers ?? {});
	const unframeable = sources
		.filter(([name, source]) =>
			UNFRAMEABLE_KINDS.includes(/** @type {any} */ (source)?.kind ?? name)
		)
		.flatMap(([, source]) => originOf(openAddress(source)));
	const selfSigned = sources
		.map(([, source]) => /** @type {any} */ (source))
		.filter((source) => source?.insecure === true)
		.flatMap((source) => {
			const api = originOf(source.url);
			return originOf(openAddress(source)).filter((origin) => api.includes(origin));
		});
	return [...new Set([...marked, ...unframeable, ...selfSigned])];
}
