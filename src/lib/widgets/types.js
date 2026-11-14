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
	'notes',
	'ups',
	'ticker'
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
	'plex-now': 6,
	cameras: 7,
	terminal: 5,
	alerts: 4,
	network: 9,
	calendar: 5,
	releases: 6,
	downloads: 8,
	notes: 5,
	ups: 6,
	ticker: 2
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
	'notes',
	'ups'
];

/** @type {Record<string, string>} */
export const TAB_LABELS = {
	traffic: 'CHARGE',
	flow: 'FLUX',
	releases: 'SORTIES',
	calendar: 'À VENIR',
	'plex-now': 'PLEX',
	cameras: 'CAMÉRAS',
	network: 'ICE',
	storage: 'STOCKAGE',
	downloads: 'TORRENTS',
	notes: 'NOTES',
	ups: 'ONDULEUR'
};

export const DEFAULT_TABS = ['traffic', 'flow', 'releases'];
export const FIRST_DESK_ID = 'main';
export const FIRST_DESK_NAME = 'DESK';
