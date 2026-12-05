/** Types de widgets connus, sans importer leurs composants : la config les valide côté serveur. */
export const WIDGET_TYPES = [
	'node',
	'guests',
	'storage',
	'counters',
	'services',
	'traffic',
	'flow',
	'topology',
	'tabs',
	'plex-now',
	'cameras',
	'terminal',
	'alerts',
	'network',
	'calendar',
	'releases',
	'downloads',
	'requests',
	'updates',
	'containers',
	'backups',
	'indexers',
	'certificates',
	'uptime',
	'remote',
	'security',
	'ai',
	'api',
	'frame',
	'notes',
	'ups',
	'ticker',
	'weather',
	'links',
	'speed',
	'home',
	'router'
];

/** Hauteur minimale de chaque carte, en cases de la grille : pas de micro-cartes. */
export const MIN_HEIGHTS = {
	node: 13,
	guests: 5,
	storage: 4,
	counters: 3,
	services: 6,
	traffic: 6,
	flow: 6,
	topology: 10,
	tabs: 6,
	'plex-now': 7,
	cameras: 7,
	terminal: 5,
	alerts: 4,
	network: 9,
	calendar: 5,
	releases: 6,
	downloads: 8,
	requests: 5,
	updates: 5,
	containers: 5,
	backups: 7,
	indexers: 5,
	certificates: 5,
	uptime: 5,
	remote: 5,
	security: 5,
	ai: 8,
	api: 5,
	frame: 5,
	notes: 5,
	ups: 6,
	ticker: 2,
	// Petites par nature : elles se glissent dans un coin de n'importe quel desk.
	weather: 6,
	links: 5,
	speed: 6,
	home: 6,
	router: 7
};
export const MAX_HEIGHT = 40;

/** Ce qu'une carte à onglets peut contenir : des widgets qui tiennent dans une carte basse. */
export const TAB_TYPES = [
	'traffic',
	'flow',
	'releases',
	'calendar',
	'plex-now',
	'cameras',
	'network',
	'storage',
	'downloads',
	'requests',
	'updates',
	'containers',
	'backups',
	'indexers',
	'certificates',
	'uptime',
	'remote',
	'security',
	'ai',
	'notes',
	'ups',
	'weather',
	'links',
	'speed',
	'home',
	'router'
];

/** @type {Record<string, string>} */
export const TAB_LABELS = {
	traffic: 'RESSOURCES',
	flow: 'FLUX',
	releases: 'SORTIES',
	calendar: 'À VENIR',
	'plex-now': 'LECTURE',
	cameras: 'CAMÉRAS',
	network: 'ICE',
	storage: 'STOCKAGE',
	downloads: 'TORRENTS',
	requests: 'DEMANDES',
	updates: 'MISES À JOUR',
	containers: 'CONTENEURS',
	backups: 'SAUVEGARDES',
	indexers: 'INDEXEURS',
	certificates: 'CERTIFICATS',
	uptime: 'DISPONIBILITÉ',
	remote: 'ACCÈS DISTANT',
	security: 'SÉCURITÉ',
	ai: 'IA',
	notes: 'NOTES',
	ups: 'ONDULEUR',
	weather: 'MÉTÉO',
	links: 'LIENS',
	speed: 'DÉBIT',
	home: 'MAISON',
	router: 'BOX'
};

export const DEFAULT_TABS = ['traffic', 'flow', 'releases'];

/**
 * Les socles de la vue en étiquettes, sous les alertes : la machine de chaque carte, ou sa rubrique. `triage`,
 * l'ancien nom, se lit encore comme `host`.
 */
export const LABEL_GROUPS = ['host', 'category', 'triage'];

/**
 * Les onglets d'une nouvelle carte à onglets : ceux par défaut, sans les vues déjà sur le desk (seules ou
 * dans une autre carte à onglets), complétés par les suivantes de `TAB_TYPES` que le desk peut afficher.
 * @param {{ type: string, tabs?: string[] }[]} widgets Les cartes du desk.
 * @param {(type: string) => boolean} [usable] Une vue dont la source est déclarée.
 * @returns {string[]}
 */
export function defaultTabs(widgets, usable = () => true) {
	const shown = new Set(
		widgets.flatMap((widget) =>
			widget.type === 'tabs' ? (widget.tabs ?? DEFAULT_TABS) : [widget.type]
		)
	);
	const free = (/** @type {string} */ type) => !shown.has(type) && usable(type);
	const tabs = DEFAULT_TABS.filter(free);
	for (const type of TAB_TYPES) {
		if (tabs.length >= DEFAULT_TABS.length) break;
		if (free(type) && !tabs.includes(type)) tabs.push(type);
	}
	// Tout est déjà sur le desk : la carte arrive quand même remplie, ses onglets se changent par son +.
	return tabs.length ? tabs : [...DEFAULT_TABS];
}
export const FIRST_DESK_ID = 'main';
export const FIRST_DESK_NAME = 'DESK';

/** Les rubriques de la bibliothèque du mode édition, dans cet ordre ; chaque `meta.js` dit la sienne. */
export const CARD_CATEGORIES = [
	{ id: 'infra', label: 'INFRA' },
	{ id: 'network', label: 'RÉSEAU' },
	{ id: 'media', label: 'MÉDIAS' },
	{ id: 'home', label: 'MAISON' },
	{ id: 'tools', label: 'OUTILS' }
];
