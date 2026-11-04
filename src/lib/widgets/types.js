/** Types de widgets connus, sans importer leurs composants : la config les valide côté serveur. */
export const WIDGET_TYPES = [
	'node',
	'guests',
	'storage',
	'counters',
	'services',
	'traffic',
	'flow',
	'diagram',
	'plex-now',
	'cameras',
	'terminal',
	'alerts',
	'network',
	'calendar',
	'releases',
	'ticker'
];

/** Hauteur minimale de chaque carte, en cases de la grille : pas de micro-cartes. */
export const MIN_HEIGHTS = {
	node: 11,
	guests: 5,
	storage: 4,
	counters: 3,
	services: 6,
	traffic: 6,
	flow: 6,
	diagram: 6,
	'plex-now': 6,
	cameras: 7,
	terminal: 5,
	alerts: 4,
	network: 9,
	calendar: 5,
	releases: 6,
	ticker: 2
};
export const MAX_HEIGHT = 40;

/** Types qui peuvent occuper le bloc central. */
export const CENTER_TYPES = ['traffic', 'flow', 'diagram', 'releases'];
