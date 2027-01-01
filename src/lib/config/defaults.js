import { stringify } from 'yaml';

/**
 * Configuration de la démo interactive (`?demo=1` ou repli sans fichier YAML) : disposition complète
 * sur données factices. Rien ici n'est propre à un homelab réel.
 */
export const CONFIG = {
	title: 'MY//HOMELAB',
	locale: 'en-GB',
	appearance: {
		theme: 'jaune',
		background: 'custom',
		wallpaper: 'city-bokeh',
		cards: 'holo',
		cardOpacity: 95,
		cardEdgeColor: 'second',
		frameLinks: true
	},
	providers: {},
	services: [],
	// Quelques favoris pour montrer la carte LIENS : les services, la carte Services les montre déjà.
	bookmarks: [
		{
			group: 'Homelab',
			items: [
				{ name: 'Selfh.st', href: 'https://selfh.st' },
				{ name: 'Awesome Selfhosted', href: 'https://awesome-selfhosted.net', abbr: 'AS' },
				{ name: 'Proxmox Docs', href: 'https://pve.proxmox.com/wiki', abbr: 'PX' }
			]
		},
		{
			group: 'Tools',
			items: [
				{ name: 'GitHub', href: 'https://github.com', abbr: 'GH' },
				{ name: 'Open-Meteo', href: 'https://open-meteo.com' }
			]
		}
	],
	layouts: {
		desktop: {
			columns: ['24rem', '1fr', '26rem'],
			widgets: [
				{ type: 'node', col: 1 },
				{ type: 'guests', col: 1 },
				{ type: 'storage', col: 1 },
				{ type: 'counters', col: 2 },
				{ type: 'services', col: 2 },
				{ type: 'tabs', col: 2, tabs: ['traffic', 'flow', 'releases', 'git'] },
				{ type: 'plex-now', col: 2, row: /** @type {const} */ ('bottom') },
				{ type: 'cameras', col: 2, row: /** @type {const} */ ('bottom') },
				{ type: 'alerts', col: 3 },
				{ type: 'terminal', col: 3 },
				{ type: 'network', col: 3 }
			]
		},
		desks: [
			// La vue en étiquettes : rien à placer, elle montre les cartes des autres desks. L'en-tête la met
			// en tête (onglet 0) et l'ouvre à l'arrivée.
			{ id: 'pouls', name: 'PULSE', labels: {} },
			{
				id: 'reseau',
				name: 'NETWORK',
				columns: ['24rem', '1fr', '26rem'],
				widgets: [
					{ type: 'network', col: 1 },
					{ type: 'guests', col: 1 },
					{ type: 'storage', col: 1 },
					{ type: 'topology', col: 2, height: 18 },
					{ type: 'flow', col: 2 },
					{ type: 'alerts', col: 3 },
					{ type: 'terminal', col: 3 },
					{ type: 'links', col: 3 }
				]
			}
		],
		// Sur mobile, ce qui demande une action passe avant le reste.
		mobile: {
			widgets: [
				'alerts',
				'node',
				'services',
				'guests',
				'terminal',
				'calendar',
				'tabs',
				'topology',
				'flow',
				'storage',
				'network',
				'counters',
				'plex-now',
				'cameras',
				'git',
				'links'
			]
		}
	}
};

/**
 * Configuration vierge écrite dans `preemdesk.yaml` au premier lancement :
 * uniquement PULSE (0) + un DESK (1) vide, sans aucune carte factice ni favori inventé.
 * La démo complète (`CONFIG`) reste accessible via `?demo=1` tant qu'aucune source n'est branchée.
 */
export const STARTER_CONFIG = {
	title: CONFIG.title,
	locale: CONFIG.locale,
	appearance: { ...CONFIG.appearance },
	providers: {},
	services: [],
	bookmarks: [],
	layouts: {
		desktop: {
			columns: ['24rem', '1fr', '26rem'],
			widgets: []
		},
		desks: [{ id: 'pouls', name: 'PULSE', labels: {} }],
		mobile: {
			widgets: []
		}
	}
};

/**
 * Le YAML écrit au premier lancement : une base vierge prête à recevoir les vraies sources
 * dans `/settings`, sans cartes ni données inventées. En anglais, comme sa `locale`.
 */
export const starterYaml = () =>
	`# Preemdesk: config created on first launch.
# Add your sources from the settings (/settings), or here: every key is described in
# config/preemdesk.example.yaml, in the Preemdesk repository.
${stringify(STARTER_CONFIG)}`;
