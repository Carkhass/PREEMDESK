import { t } from '#lib/i18n/t.js';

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
	'energy',
	'ticker',
	'weather',
	'links',
	'speed',
	'home',
	'router',
	'switch',
	'lan',
	'facts',
	'gallery',
	'printer3d',
	'kvm',
	'sync',
	'automations',
	'git'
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
	energy: 6,
	ticker: 2,
	// Petites par nature : elles se glissent dans un coin de n'importe quel desk.
	weather: 6,
	links: 5,
	speed: 6,
	home: 6,
	router: 7,
	switch: 7,
	lan: 12,
	facts: 7,
	gallery: 5,
	printer3d: 7,
	kvm: 6,
	sync: 6,
	automations: 6,
	git: 7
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
	'energy',
	'weather',
	'links',
	'speed',
	'home',
	'router',
	'switch',
	'facts',
	'gallery',
	'printer3d',
	'kvm',
	'sync',
	'automations',
	'git'
];

/** @type {Record<string, string>} */
export const TAB_LABELS = {
	get traffic() {
		return t('RESSOURCES');
	},
	get flow() {
		return t('FLUX');
	},
	get releases() {
		return t('CALENDRIER');
	},
	get calendar() {
		return t('SORTIES');
	},
	get 'plex-now'() {
		return t('LECTURE');
	},
	get cameras() {
		return t('CAMÉRAS');
	},
	get network() {
		return t('ICE');
	},
	get storage() {
		return t('STOCKAGE');
	},
	get downloads() {
		return t('TORRENTS');
	},
	get requests() {
		return t('DEMANDES');
	},
	get updates() {
		return t('MAJ');
	},
	get containers() {
		return t('CONTENEURS');
	},
	get backups() {
		return t('SAUVEGARDES');
	},
	get indexers() {
		return t('INDEXEURS');
	},
	get certificates() {
		return t('CERTIFICATS');
	},
	get uptime() {
		return t('DISPONIBILITÉ');
	},
	get remote() {
		return t('VPN');
	},
	get security() {
		return t('SÉCURITÉ');
	},
	get ai() {
		return t('IA');
	},
	get notes() {
		return t('NOTES');
	},
	get ups() {
		return t('ONDULEUR');
	},
	get energy() {
		return t('ÉNERGIE');
	},
	get weather() {
		return t('MÉTÉO');
	},
	get links() {
		return t('LIENS');
	},
	get speed() {
		return t('DÉBIT');
	},
	get home() {
		return t('MAISON');
	},
	get router() {
		return t('BOX');
	},
	get switch() {
		return t('SWITCH');
	},
	get facts() {
		return t('CULTURE');
	},
	get gallery() {
		return t('GALERIE');
	},
	get printer3d() {
		return t('IMPRESSION 3D');
	},
	get kvm() {
		return t('KVM // IP');
	},
	get sync() {
		return t('FICHIERS');
	},
	get automations() {
		return t('CI // FLUX');
	},
	get git() {
		return t('GIT');
	}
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
	{
		id: 'infra',
		get label() {
			return t('INFRA');
		}
	},
	{
		id: 'network',
		get label() {
			return t('RÉSEAU');
		}
	},
	{
		id: 'media',
		get label() {
			return t('MÉDIAS');
		}
	},
	{
		id: 'home',
		get label() {
			return t('MAISON');
		}
	},
	{
		id: 'tools',
		get label() {
			return t('OUTILS');
		}
	}
];
