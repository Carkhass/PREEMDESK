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

/** Types qui peuvent occuper le bloc central. */
export const CENTER_TYPES = ['traffic', 'flow', 'diagram', 'releases'];
