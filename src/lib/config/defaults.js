/**
 * Configuration d'exemple, calquée sur `config/preemdesk.example.yaml`.
 * Le moteur YAML (P1) remplacera ce module ; rien ici n'est propre à un homelab réel.
 */
export const CONFIG = {
	title: 'MY//HOMELAB',
	locale: 'fr-FR',
	layouts: {
		desktop: {
			columns: ['24rem', 'minmax(0, 1fr)', '26rem'],
			widgets: [
				{ type: 'node', col: 1 },
				{ type: 'guests', col: 1 },
				{ type: 'storage', col: 1 },
				{ type: 'counters', col: 2 },
				{ type: 'services', col: 2 },
				{ type: 'traffic', col: 2 },
				{ type: 'plex-now', col: 2, row: /** @type {const} */ ('bottom') },
				{ type: 'cameras', col: 2, row: /** @type {const} */ ('bottom') },
				{ type: 'terminal', col: 3 },
				{ type: 'alerts', col: 3 },
				{ type: 'network', col: 3 }
			],
			// Sur mobile, ce qui demande une action passe avant le reste.
			mobile: [
				'alerts',
				'node',
				'services',
				'guests',
				'terminal',
				'calendar',
				'traffic',
				'flow',
				'diagram',
				'storage',
				'network',
				'counters',
				'plex-now',
				'cameras'
			]
		}
	}
};
