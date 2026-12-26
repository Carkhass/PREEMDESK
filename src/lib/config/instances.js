/**
 * Sources nommées et cartes qui les choisissent. Une source est déclarée sous `providers.<nom>` ; son
 * `kind` dit de quel service il s'agit, et vaut son nom s'il est absent (`providers.proxmox` reste un
 * Proxmox). On peut donc en déclarer plusieurs du même service : `pve-garage: { kind: proxmox, … }`.
 *
 * Une carte choisit ses sources avec `sources: [nom, …]` ; sans elle, elle prend la source par défaut
 * de chaque service, la première déclarée. Une carte d'hyperviseur n'en affiche qu'une ; une carte qui
 * réunit plusieurs services (compteurs, réseau…) en accepte plusieurs, une par service ; les cartes Invités
 * et Stockage réunissent plusieurs sources, deux Proxmox compris.
 *
 * @typedef {{ name: string, kind: string, config: Record<string, any> }} Instance
 */
import { t } from '#lib/i18n/t.js';
import { SOURCES } from '#lib/sources/index.js';

/** Les derniers téléchargements terminés que montre sa carte, par défaut et au plus. */
export const DEFAULT_DONE_COUNT = 5;
export { MAX_DONE_COUNT } from '#lib/sources/qbittorrent.js';

/** Nom d'une source : celui qu'on écrit dans `sources`, et dans les clés de données. */
export const SOURCE_NAME = /^[a-z0-9][a-z0-9-]{0,31}$/;

/**
 * Combien de sources chaque carte affiche à la fois. `one` : une seule (un hyperviseur par carte).
 * `many` : une par service. `merge` : celles qu'elle coche, même deux du même service, lues chacune
 * puis réunies (`MERGERS`, index.server.js). Les cartes absentes d'ici (services, alertes, flux…) lisent
 * toutes les sources par défaut.
 */
const CARD_MODES = /** @type {const} */ ({
	// Un hyperviseur seul (vue détaillée) ou plusieurs cochés ensemble (baie rack / cluster).
	node: 'merge',
	// Les invités de plusieurs hyperviseurs dans la même liste, chacun sous son hôte.
	guests: 'merge',
	// Les volumes et les disques de plusieurs machines, chacune dans son socle.
	storage: 'merge',
	// Ressources réunit les machines qu'elle nomme (`options.machines`), de toutes les sources.
	traffic: 'many',
	// La lecture en cours réunit les lecteurs : Plex (par Tautulli) et Jellyfin dans la même carte.
	'plex-now': 'many',
	cameras: 'one',
	downloads: 'one',
	// Un Seerr par carte : la première source, ou celle que la carte nomme.
	requests: 'one',
	// Un outil de surveillance des images par carte : What's Up Docker ou Cup.
	updates: 'one',
	// Un gestionnaire de conteneurs par carte : Portainer ou Docker.
	containers: 'one',
	backups: 'one',
	indexers: 'one',
	uptime: 'one',
	// Un réseau par carte : Tailscale ou Headscale.
	remote: 'one',
	// Un CrowdSec par carte.
	security: 'one',
	// Le modèle de l'assistant et les modèles locaux Ollama / Open WebUI.
	ai: 'merge',
	// Une API par carte : celle qu'elle nomme, sinon la première source `kind: api`.
	api: 'one',
	// Un onduleur par NUT / apcupsd.
	ups: 'one',
	// Énergie réunit onduleurs, prises Shelly, RAPL et capteurs Home Assistant.
	energy: 'many',
	// Une ville par carte : deux lieux, deux cartes.
	weather: 'one',
	facts: 'one',
	// Une galerie par carte : Wallhaven sur l'une, la NASA sur l'autre.
	gallery: 'one',
	// Une maison par carte : la première source Home Assistant, ou celle que la carte nomme.
	home: 'one',
	// Une box par carte : la première source Freebox, ou celle que la carte nomme.
	router: 'one',
	// Un switch SNMP par carte : la première source snmp, ou celle que la carte nomme.
	switch: 'one',
	// La scène du réseau : une box ou un routeur par carte, avec tous les switchs SNMP.
	lan: 'one',
	counters: 'many',
	calendar: 'many',
	releases: 'many',
	// Le filtrage DNS additionne ses filtres : AdGuard et Pi-hole dans la même carte.
	network: 'many',
	// La latence, mesurée par Preemdesk, et le débit d'un outil de test (Speedtest Tracker ou MySpeed).
	speed: 'many',
	// Imprimantes 3D (Bambu Lab, Moonraker, OctoPrint) et KVM sur IP (PiKVM, JetKVM, NanoKVM).
	printer3d: 'merge',
	kvm: 'merge',
	sync: 'merge',
	automations: 'merge'
});

/**
 * Les services qui alimentent chaque carte (`cards` dans leur fiche), dans l'ordre du registre, et
 * combien d'entre eux elle affiche à la fois.
 * @type {Record<string, { kinds: string[], mode: 'one' | 'many' | 'merge' }>}
 */
export const CARD_SOURCES = Object.fromEntries(
	Object.entries(CARD_MODES).map(([card, mode]) => [
		card,
		{ kinds: SOURCES.filter((source) => source.cards?.includes(card)).map(({ id }) => id), mode }
	])
);

/**
 * Les sources déclarées, dans l'ordre du fichier.
 * @param {Record<string, any> | undefined} providers
 * @returns {Instance[]}
 */
export function providerInstances(providers) {
	return Object.entries(providers ?? {})
		.filter(([, config]) => config && typeof config === 'object')
		.map(([name, config]) => ({ name, kind: config.kind ?? name, config }));
}

/** Les galeries sans clé ni réglage : dès qu'une galerie est déclarée, une carte peut aussi les nommer. */
const FREE_GALLERIES = ['wallhaven', 'nasa'];

/**
 * Les sources qu'une carte peut nommer : celles du fichier, puis ces galeries-là. Un nom déjà pris garde son sens.
 * @param {Record<string, any> | undefined} providers
 * @returns {Instance[]}
 */
export function cardInstances(providers) {
	const instances = providerInstances(providers);
	if (!instances.some(({ kind }) => kind === 'gallery')) return instances;
	return [
		...instances,
		...FREE_GALLERIES.filter((from) => !instances.some(({ name }) => name === from)).map(
			(from) => ({ name: from, kind: 'gallery', config: { kind: 'gallery', from } })
		)
	];
}

/**
 * Les galeries que propose une carte Galerie, avec leur origine : celles du fichier, puis les origines sans clé
 * qu'aucune d'elles ne montre déjà.
 * @param {Record<string, any> | undefined} providers
 * @returns {{ name: string, kind: string, from: string }[]}
 */
export function galleryChoices(providers) {
	const declared = providerInstances(providers).filter(({ kind }) => kind === 'gallery').length;
	const all = cardInstances(providers)
		.filter(({ kind }) => kind === 'gallery')
		.map(({ name, kind, config }) => ({ name, kind, from: config.from ?? 'wallhaven' }));
	const own = all.slice(0, declared);
	return [
		...own,
		...all.slice(declared).filter((free) => !own.some(({ from }) => from === free.from))
	];
}

/**
 * Les sources entre lesquelles une carte peut choisir (une, ou plusieurs à cocher), dans l'ordre du fichier.
 * Vide pour une carte qui réunit plusieurs services : elle les lit tous.
 * @param {string} type
 * @param {{ name: string, kind: string }[]} instances
 * @returns {{ name: string, kind: string }[]}
 */
export function sourceChoices(type, instances) {
	const role = /** @type {Record<string, { kinds: string[], mode: string }>} */ (CARD_SOURCES)[type];
	if (role?.mode !== 'one' && role?.mode !== 'merge') return [];
	return instances
		.filter((instance) => role.kinds.includes(instance.kind))
		.map(({ name, kind }) => ({ name, kind }));
}

/**
 * La source que lit une carte à source unique : celle qu'elle nomme, sinon la première déclarée pour son
 * type. `null` pour une carte qui réunit plusieurs services, ou sans source possible.
 * @param {{ type: string, sources?: string[] }} widget
 * @param {{ name: string, kind: string }[]} instances
 * @returns {string | null}
 */
export function cardSource(widget, instances) {
	const choices = sourceChoices(widget.type, instances);
	if (!choices.length) return null;
	return widget.sources?.[0] ?? choices[0].name;
}

/**
 * Les sources qu'une nouvelle carte de ce type peut encore lire sur un desk : une même source ne
 * s'affiche jamais deux fois. `except` écarte une carte du compte, celle dont on change la source.
 * @param {string} type
 * @param {{ type: string, sources?: string[] }[]} widgets Les cartes du desk.
 * @param {{ name: string, kind: string }[]} instances
 * @param {number} [except] L'index d'une carte à ne pas compter.
 * @returns {string[]}
 */
export function freeSources(type, widgets, instances, except = -1) {
	const taken = new Set(
		widgets
			.filter((widget, i) => i !== except && widget.type === type)
			.flatMap((widget) =>
				widget.sources?.length ? widget.sources : [cardSource(widget, instances)]
			)
	);
	return sourceChoices(type, instances)
		.map((choice) => choice.name)
		.filter((name) => !taken.has(name));
}

/**
 * Toutes les cartes de la config : chaque desk, chaque disposition et chaque écran.
 * @param {any} config
 * @returns {any[]}
 */
export function configWidgets(config) {
	const { desktop, wide, desks = [] } = config.layouts ?? {};
	return [desktop, wide, ...desks, ...desks.map((/** @type {any} */ desk) => desk.wide)]
		.filter(Boolean)
		.flatMap((/** @type {any} */ layout) => [layout, ...(layout.screens ?? [])])
		.flatMap((/** @type {any} */ layout) => layout.widgets ?? []);
}

/**
 * La place d'une carte dans l'ordre du téléphone : son type, suivi de sa source si elle en nomme une.
 * Deux cartes Hyperviseur du même desk s'y rangent chacune à sa place.
 * @param {{ type: string, sources?: string[] }} widget
 */
export const mobileKey = (widget) => dataKey(widget.type, widget.sources);

/**
 * La clé sous laquelle une carte reçoit ses données : son type, suivi de ses sources si elle en choisit.
 * @param {string} type
 * @param {string[] | undefined} [sources]
 */
export function dataKey(type, sources) {
	return sources?.length ? `${type}@${sources.join('+')}` : type;
}

/** @param {string} key */
export function parseDataKey(key) {
	const [type, list] = key.split('@');
	return { type, sources: list ? list.split('+') : [] };
}

/** @param {string} key */
export const typeOfKey = (key) => key.split('@')[0];

/**
 * Ce qui cloche dans les sources choisies par une carte, ou `null`.
 * @param {string} type
 * @param {string[]} sources
 * @param {Instance[]} instances
 */
export function sourcesProblem(type, sources, instances) {
	const role = CARD_SOURCES[type];
	if (!role) return t('cette carte lit toutes les sources : `sources` ne la concerne pas');
	if (role.mode === 'one' && sources.length > 1) return t('cette carte affiche une seule source');
	if (new Set(sources).size < sources.length) return t('une source nommée deux fois');
	const seen = new Set();
	for (const name of sources) {
		const instance = instances.find((item) => item.name === name);
		if (!instance) return t('source inconnue : {name} (à déclarer sous providers)', { name });
		if (!role.kinds.includes(instance.kind)) {
			const what = name === instance.kind ? name : `${name} (${instance.kind})`;
			return t('{what} ne convient pas : cette carte lit {kinds}', { what, kinds: role.kinds.join(', ') });
		}
		if (seen.has(instance.kind) && role.mode !== 'merge') {
			return t('deux sources {kind} : une seule par service', { kind: instance.kind });
		}
		seen.add(instance.kind);
	}
	return null;
}

/**
 * Les sources que lit une carte, sous la forme `{ service: config }` que les providers attendent.
 * Par défaut, la première source de chaque service ; celles que la carte nomme prennent leur place.
 * Un Proxmox lit ses propres sondes (`sensors`). La source Sondes ne va qu'avec celui par défaut : elle prêterait
 * sinon ses cœurs et ses températures à une autre machine.
 * @param {Instance[]} instances
 * @param {string[]} [sources]
 * @returns {Record<string, any>}
 */
export function providersView(instances, sources = []) {
	/** @type {Record<string, any>} */
	const view = {};
	// Chaque config garde le nom de sa source : une affiche ou une alerte doit pouvoir la retrouver.
	/** @param {Instance} instance */
	const named = (instance) => ({ ...instance.config, sourceName: instance.name });
	for (const instance of instances) view[instance.kind] ??= named(instance);
	const defaultProxmox = view.proxmox?.sourceName;
	for (const name of sources) {
		const instance = instances.find((item) => item.name === name);
		if (instance) view[instance.kind] = named(instance);
	}
	if (view.proxmox?.sensors) view.sensors = { url: view.proxmox.sensors };
	else if (view.proxmox?.sourceName !== defaultProxmox) delete view.sensors;
	return view;
}

/**
 * L'adresse qu'ouvre le navigateur pour une source : `href` si elle est déclarée, sinon celle
 * qu'appelle le serveur. Elle part au navigateur : une adresse qui porte des identifiants n'en a pas.
 * @param {{ href?: string, url?: string } | undefined} config
 * @returns {string | null}
 */
export function openAddress(config) {
	const address = config?.href ?? config?.url;
	if (!address) return null;
	try {
		const { username, password } = new URL(address);
		return username || password ? null : address;
	} catch {
		return null;
	}
}

/**
 * Ce qu'ouvre le titre d'une carte : son service, quand elle en lit un seul. Une carte qui en réunit
 * plusieurs (compteurs, calendrier…) n'a pas de destination évidente, et une carte sans source non plus.
 * La lecture en cours n'en a jamais : ce sont les noms de ses sources qui mènent à elles.
 * @param {string} key La clé de données de la carte (`type@sources`).
 * @param {Instance[]} instances
 * @returns {{ href: string, name: string } | null}
 */
export function cardLink(key, instances) {
	const { type, sources } = parseDataKey(key);
	const role = /** @type {Record<string, { kinds: string[], mode: string }>} */ (CARD_SOURCES)[type];
	if (!role || type === 'plex-now') return null;
	// Sans `sources`, la première source de chaque service ; une carte à source unique ou à cocher garde
	// la première déclarée, comme ses données.
	const defaults = instances.filter(
		(instance, i) =>
			role.kinds.includes(instance.kind) &&
			instances.findIndex((other) => other.kind === instance.kind) === i
	);
	const read = sources.length
		? instances.filter((instance) => sources.includes(instance.name))
		: role.mode === 'many'
			? defaults
			: defaults.slice(0, 1);
	if (read.length !== 1) return null;
	const page = SOURCES.find((source) => source.id === read[0].kind)?.page !== false;
	const href = page ? openAddress(read[0].config) : (read[0].config?.href ?? null);
	return href ? { href, name: read[0].name } : null;
}

/**
 * Les cartes de la config dont les sources ne vont pas, avec leur chemin dans le fichier.
 * @param {any} config Une config déjà validée.
 * @returns {{ path: (string | number)[], message: string }[]}
 */
export function cardSourceErrors(config) {
	const instances = cardInstances(config.providers);
	const layouts = config.layouts ?? {};
	/** @type {{ path: (string | number)[], widgets: any[] }[]} */
	const lists = [];
	for (const which of ['desktop', 'wide']) {
		if (layouts[which]) lists.push({ path: ['layouts', which], widgets: layouts[which].widgets });
	}
	for (const [i, desk] of (layouts.desks ?? []).entries()) {
		lists.push({ path: ['layouts', 'desks', i], widgets: desk.widgets });
		if (desk.wide) lists.push({ path: ['layouts', 'desks', i, 'wide'], widgets: desk.wide.widgets });
	}
	return lists.flatMap(({ path, widgets }) =>
		widgets.flatMap((/** @type {any} */ widget, /** @type {number} */ i) => {
			if (!widget.sources?.length) return [];
			const message = sourcesProblem(widget.type, widget.sources, instances);
			return message ? [{ path: [...path, 'widgets', i, 'sources'], message }] : [];
		})
	);
}
