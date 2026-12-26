import { t } from '#lib/i18n/t.js';

/**
 * Import depuis Homepage : `services.yaml` (groupes, services et leurs cartes) et `bookmarks.yaml`, déjà
 * lus en objets, deviennent des services, des favoris et des sources de Preemdesk. Rien n'est écrit ici : le
 * serveur montre d'abord le plan, puis l'écrit par les chemins habituels (clés dans `.env`).
 */

/** Une valeur que Homepage lit dans ses propres variables (`{{HOMEPAGE_VAR_X}}`) : elle n'est pas ici. */
const TEMPLATE = /\{\{\s*HOMEPAGE_/;

/** @param {any} value */
const text = (value) => (typeof value === 'string' ? value.trim() : '');
/** @param {any} value */
const isUrl = (value) => /^https?:\/\/\S+$/.test(text(value));

/** @param {any} widget */
const urlKey = (widget) => ({ url: widget.url, key: widget.key });
/** @param {any} widget */
const urlLogin = (widget) => ({
	url: widget.url,
	...(widget.username ? { login: `${widget.username}!${widget.password ?? ''}` } : {})
});

/**
 * Les cartes de Homepage qui ont une source dans Preemdesk : le service visé, et ses champs.
 * @type {Record<string, { kind: string, values: (widget: any) => Record<string, any>, check?: (widget: any) => string }>}
 */
const WIDGETS = {
	sonarr: { kind: 'sonarr', values: urlKey },
	radarr: { kind: 'radarr', values: urlKey },
	lidarr: { kind: 'lidarr', values: urlKey },
	overseerr: { kind: 'overseerr', values: urlKey },
	jellyseerr: { kind: 'overseerr', values: urlKey },
	audiobookshelf: { kind: 'audiobookshelf', values: urlKey },
	immich: { kind: 'immich', values: urlKey },
	prowlarr: { kind: 'prowlarr', values: urlKey },
	paperlessngx: { kind: 'paperless', values: urlKey },
	miniflux: { kind: 'miniflux', values: urlKey },
	opnsense: {
		kind: 'opnsense',
		values: (widget) => ({ url: widget.url, key: widget.username, secret: widget.password })
	},
	openwrt: { kind: 'openwrt', values: urlLogin },
	freshrss: { kind: 'freshrss', values: urlLogin },
	nextcloud: {
		kind: 'nextcloud',
		values: (widget) =>
			widget.key ? { url: widget.url, key: widget.key } : urlLogin(widget)
	},
	headscale: { kind: 'headscale', values: urlKey },
	// La carte de Homepage lit une page de statut ; Preemdesk, les métriques, avec une clé d'API.
	uptimekuma: {
		kind: 'uptimekuma',
		values: (widget) => ({ url: widget.url }),
		check: () => t("clé d'API à créer dans Uptime Kuma, source à ajouter depuis API")
	},
	tautulli: { kind: 'tautulli', values: urlKey },
	plex: { kind: 'plex', values: urlKey },
	jellyfin: { kind: 'jellyfin', values: urlKey },
	emby: { kind: 'emby', values: urlKey },
	homeassistant: { kind: 'homeassistant', values: urlKey },
	unraid: { kind: 'unraid', values: urlKey },
	truenas: {
		kind: 'truenas',
		values: urlKey,
		check: (widget) => (text(widget.key) ? '' : t("clé d'API à créer, source à ajouter depuis API"))
	},
	diskstation: { kind: 'synology', values: urlLogin },
	portainer: { kind: 'portainer', values: urlKey },
	pihole: {
		kind: 'pihole',
		values: urlKey,
		check: (widget) => (String(widget.version) === '6' ? '' : t('Pi-hole 6 seulement'))
	},
	qbittorrent: { kind: 'qbittorrent', values: urlLogin },
	transmission: { kind: 'transmission', values: urlLogin },
	deluge: { kind: 'deluge', values: (widget) => ({ url: widget.url, key: widget.password }) },
	sabnzbd: { kind: 'sabnzbd', values: urlKey },
	technitium: { kind: 'technitium', values: urlKey },
	whatsupdocker: { kind: 'wud', values: urlLogin },
	nzbget: { kind: 'nzbget', values: urlLogin },
	adguard: { kind: 'adguard', values: urlLogin },
	frigate: { kind: 'frigate', values: urlLogin },
	proxmox: {
		kind: 'proxmox',
		values: (widget) => ({
			url: widget.url,
			node: widget.node,
			token: `${widget.username}=${widget.password}`
		}),
		check: (widget) => (text(widget.node) ? '' : t('nœud à préciser, source à ajouter depuis API'))
	},
	proxmoxbackupserver: {
		kind: 'pbs',
		values: (widget) => ({ url: widget.url, token: `${widget.username}:${widget.password}` })
	},
	cloudflared: {
		kind: 'cloudflare',
		values: (widget) => ({ account: widget.accountid, tunnel: widget.tunnelid, key: widget.key })
	}
};

/**
 * Les entrées d'une liste Homepage : chacune est un objet à une seule clé, son nom.
 * @param {any} list
 * @returns {[string, any][]}
 */
const entries = (list) =>
	(Array.isArray(list) ? list : [])
		.filter((entry) => entry && typeof entry === 'object' && !Array.isArray(entry))
		.flatMap((entry) => Object.entries(entry))
		.map(([name, value]) => [String(name).trim(), value]);

/**
 * @typedef {{ name: string, href: string, ping?: string, container?: string }} ImportedService
 * @typedef {{ name: string, href: string, abbr?: string }} ImportedBookmark
 * @typedef {{ id: string, kind: string, values: Record<string, any>, from: string }} ImportedSource
 * @typedef {{
 *   services: { group: string, items: ImportedService[] }[],
 *   bookmarks: { group: string, items: ImportedBookmark[] }[],
 *   sources: ImportedSource[],
 *   notes: string[]
 * }} HomepagePlan
 */

/**
 * @param {{ services?: any, bookmarks?: any }} homepage Les fichiers de Homepage, déjà lus.
 * @param {{ services: string[], bookmarks: string[], providers: Record<string, any> }} current
 *   Ce que Preemdesk a déjà : noms des services, noms des favoris, sources.
 * @returns {HomepagePlan}
 */
export function homepageImport(homepage, current) {
	/** @type {string[]} */
	const notes = [];
	const takenServices = new Set(current.services);
	const takenBookmarks = new Set(current.bookmarks);
	const providers = { ...current.providers };

	/** @type {Map<string, ImportedService[]>} */
	const groups = new Map();
	/** @type {ImportedSource[]} */
	const sources = [];

	/**
	 * Un groupe de Homepage ; ses sous-groupes deviennent des groupes à part.
	 * @param {string} group
	 * @param {any} list
	 */
	const readGroup = (group, list) => {
		for (const [name, item] of entries(list)) {
			if (Array.isArray(item)) {
				readGroup(name, item);
				continue;
			}
			if (!item || typeof item !== 'object') continue;
			readService(group, name, item);
		}
	};

	/**
	 * @param {string} group
	 * @param {string} name
	 * @param {any} item
	 */
	const readService = (group, name, item) => {
		const widget = item.widget && typeof item.widget === 'object' ? item.widget : null;
		if (widget) readWidget(name, widget, item.href);
		if (takenServices.has(name)) {
			notes.push(t('{name} : déjà dans Services, gardé tel quel', { name }));
			return;
		}
		const href = [item.href, item.siteMonitor, widget?.url].find(
			(value) => isUrl(value) && !TEMPLATE.test(value)
		);
		if (!href) {
			notes.push(t('{name} : sans adresse lisible, non importé', { name }));
			return;
		}
		/** @type {ImportedService} */
		const service = { name: name.slice(0, 40), href: text(href) };
		if (isUrl(item.siteMonitor) && text(item.siteMonitor) !== service.href) {
			service.ping = text(item.siteMonitor);
		}
		if (text(item.container)) service.container = text(item.container);
		takenServices.add(service.name);
		const key = group.slice(0, 40) || 'Homepage';
		groups.set(key, [...(groups.get(key) ?? []), service]);
	};

	/**
	 * @param {string} service
	 * @param {any} widget
	 * @param {any} href
	 */
	const readWidget = (service, widget, href) => {
		const type = text(widget.type);
		const known = WIDGETS[type];
		if (!known) {
			if (type) notes.push(t("{service} : la carte {type} n'a pas de source ici", { service, type }));
			return;
		}
		const problem = known.check?.(widget) ?? '';
		if (problem) {
			notes.push(t('{name} : {message}', { name: service, message: problem }));
			return;
		}
		const values = known.values(widget);
		if (Object.values(values).some((value) => TEMPLATE.test(String(value)))) {
			notes.push(
				t('{service} : clé dans les variables de Homepage ({{HOMEPAGE_VAR_…}}), à saisir dans API', { service })
			);
			return;
		}
		const sameUrl = Object.values(providers).some(
			(provider) => text(provider?.url) && text(provider?.url) === text(values.url)
		);
		// Une source sans adresse (Cloudflare) n'existe qu'une fois.
		if (sameUrl || (!values.url && known.kind in providers)) {
			notes.push(t('{service} : sa source existe déjà', { service }));
			return;
		}
		let id = known.kind;
		for (let n = 2; id in providers; n += 1) id = `${known.kind}-${n}`;
		if (isUrl(href) && !TEMPLATE.test(href) && text(href) !== text(values.url)) {
			values.href = text(href);
		}
		providers[id] = values;
		sources.push({ id, kind: known.kind, values, from: service });
	};

	for (const [group, list] of entries(homepage.services)) readGroup(group, list);

	/** @type {{ group: string, items: ImportedBookmark[] }[]} */
	const bookmarks = [];
	for (const [group, list] of entries(homepage.bookmarks)) {
		/** @type {ImportedBookmark[]} */
		const items = [];
		for (const [name, value] of entries(list)) {
			const fields = Array.isArray(value) ? value[0] : value;
			const href = text(fields?.href);
			if (!isUrl(href)) {
				notes.push(t('Favori {name} : sans adresse lisible, non importé', { name }));
				continue;
			}
			if (takenBookmarks.has(name)) continue;
			takenBookmarks.add(name);
			const abbr = text(fields?.abbr).slice(0, 3);
			items.push({ name: name.slice(0, 60), href, ...(abbr ? { abbr } : {}) });
		}
		if (items.length) bookmarks.push({ group: group.slice(0, 40) || 'Homepage', items });
	}

	return {
		services: [...groups].map(([group, items]) => ({ group, items })),
		bookmarks,
		sources,
		notes
	};
}
